-- MARIA CARU | Validação segura do catálogo dinâmico nos pedidos
-- Execute APÓS atualizar os arquivos JS do site e do painel.
-- Não apaga pedidos nem altera tabelas, produtos, fotos ou políticas RLS.
-- Preserva o trigger existente: trg_validar_pedido_maria_caru.

CREATE OR REPLACE FUNCTION public.validar_pedido_maria_caru()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    cfg public.configuracao_loja%ROWTYPE;
    agora_local timestamp;
    dia_semana text;
    faixa jsonb;
    inicio_hora time;
    fim_hora time;
    item_record record;
    item jsonb;
    itens_validados jsonb := '[]'::jsonb;
    produto public.menu_products%ROWTYPE;
    produto_uuid uuid;
    variante text;
    nome_item text;
    tamanho_item text;
    chave_item text;
    disponivel_item boolean;
    quantidade_item integer;
    preco_unitario numeric(10,2);
    total_item numeric(12,2);
    subtotal_calculado numeric(12,2) := 0;
    email_autenticado text;
    pedido_presencial_autorizado boolean := false;
BEGIN
    email_autenticado := lower(coalesce(auth.jwt() ->> 'email', ''));
    pedido_presencial_autorizado :=
        coalesce(new.status, '') = 'presencial'
        AND email_autenticado = 'mariacaruloja@gmail.com';

    -- Não permita que um visitante se passe por pedido presencial.
    IF coalesce(new.status, '') = 'presencial'
       AND NOT pedido_presencial_autorizado THEN
        RAISE EXCEPTION 'Pedido presencial não autorizado.';
    END IF;

    -- Pedidos online continuam sujeitos ao horário da loja.
    -- O gestor presencial autenticado pode registrar vendas fora do horário,
    -- mas seus produtos e preços também serão validados abaixo.
    IF NOT pedido_presencial_autorizado THEN
        SELECT * INTO cfg
        FROM public.configuracao_loja
        WHERE id = true;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'A loja ainda não foi configurada. Tente novamente em instantes.';
        END IF;

        IF cfg.fechamento_manual THEN
            RAISE EXCEPTION 'A Maria Caru está temporariamente fechada. Tente novamente mais tarde.';
        END IF;

        agora_local := now() AT TIME ZONE 'America/Sao_Paulo';
        dia_semana := extract(dow FROM agora_local)::int::text;
        faixa := cfg.horarios -> dia_semana;

        IF faixa IS NULL OR coalesce((faixa ->> 'aberto')::boolean, false) IS FALSE THEN
            RAISE EXCEPTION 'A Maria Caru está fechada neste dia. Confira nossos horários no cardápio.';
        END IF;

        inicio_hora := (faixa ->> 'inicio')::time;
        fim_hora := (faixa ->> 'fim')::time;

        IF agora_local::time < inicio_hora OR agora_local::time >= fim_hora THEN
            RAISE EXCEPTION 'Estamos fora do horário de funcionamento. Confira os horários no cardápio.';
        END IF;
    END IF;

    IF jsonb_typeof(new.itens) IS DISTINCT FROM 'array'
       OR jsonb_array_length(new.itens) = 0 THEN
        RAISE EXCEPTION 'O pedido precisa conter ao menos um item.';
    END IF;

    -- Cada item é validado pelo UUID e variante do catálogo.
    -- Compatibilidade sem UUID fica restrita aos nomes antigos no pedido
    -- presencial autenticado; pedidos online novos precisam enviar UUID.
    FOR item_record IN
        SELECT value, ordinality
        FROM jsonb_array_elements(new.itens) WITH ORDINALITY AS x(value, ordinality)
    LOOP
        item := item_record.value;
        nome_item := lower(trim(coalesce(item ->> 'nome', '')));
        tamanho_item := upper(trim(coalesce(item ->> 'tamanho', '')));
        quantidade_item := coalesce(nullif(item ->> 'quantidade', '')::integer, 1);

        IF quantidade_item < 1 OR quantidade_item > 99 THEN
            RAISE EXCEPTION 'Quantidade inválida no item %.', coalesce(item ->> 'nome', 'desconhecido');
        END IF;

        IF nullif(item ->> 'produto_id', '') IS NOT NULL THEN
            BEGIN
                produto_uuid := (item ->> 'produto_id')::uuid;
            EXCEPTION WHEN invalid_text_representation THEN
                RAISE EXCEPTION 'Identificador inválido para o produto %.', coalesce(item ->> 'nome', 'desconhecido');
            END;

            SELECT * INTO produto
            FROM public.menu_products p
            WHERE p.id = produto_uuid;

            IF NOT FOUND OR produto.active IS FALSE THEN
                RAISE EXCEPTION 'O produto % não está disponível no cardápio.', coalesce(item ->> 'nome', 'selecionado');
            END IF;

            variante := trim(coalesce(item ->> 'variante', ''));
            IF produto.price_mode = 'sizes' THEN
                variante := upper(variante);
            ELSE
                variante := lower(variante);
            END IF;

            IF produto.price_mode = 'sizes' THEN
                IF variante NOT IN ('P', 'M', 'G') THEN
                    RAISE EXCEPTION 'Tamanho inválido para o produto %.', produto.name;
                END IF;
                preco_unitario := coalesce((produto.prices ->> variante)::numeric, 0);
                tamanho_item := upper(variante);
            ELSE
                IF variante <> 'unico' THEN
                    RAISE EXCEPTION 'Variante inválida para o produto %.', produto.name;
                END IF;
                preco_unitario := produto.price_single;
                tamanho_item := '';
            END IF;

            IF preco_unitario IS NULL OR preco_unitario <= 0 THEN
                RAISE EXCEPTION 'O produto % está sem preço válido cadastrado.', produto.name;
            END IF;

            SELECT a.available INTO disponivel_item
            FROM public.menu_product_availability a
            WHERE a.product_id = produto_uuid
              AND a.variant = variante;

            IF NOT FOUND OR disponivel_item IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION 'O item % (%) está esgotado ou sem disponibilidade cadastrada.',
                    produto.name, CASE WHEN variante = 'unico' THEN 'único' ELSE variante END;
            END IF;

            total_item := preco_unitario * quantidade_item;

            -- Substitui dados apresentados pelo navegador pelos valores oficiais.
            item := jsonb_set(item, '{produto_id}', to_jsonb(produto_uuid::text), true);
            item := jsonb_set(item, '{variante}', to_jsonb(variante), true);
            item := jsonb_set(item, '{nome}', to_jsonb(produto.name), true);
            item := jsonb_set(item, '{tamanho}', CASE WHEN tamanho_item = '' THEN 'null'::jsonb ELSE to_jsonb(tamanho_item) END, true);
            item := jsonb_set(item, '{quantidade}', to_jsonb(quantidade_item), true);
            item := jsonb_set(item, '{preco_unitario}', to_jsonb(preco_unitario), true);
            item := jsonb_set(item, '{total}', to_jsonb(total_item), true);

        ELSE
            -- Itens antigos sem UUID só podem ser incluídos pelo gestor
            -- autenticado no fluxo presencial. O site online deve usar o catálogo novo.
            IF NOT pedido_presencial_autorizado THEN
                RAISE EXCEPTION 'Atualize o cardápio para enviar o identificador do produto %.',
                    coalesce(item ->> 'nome', 'desconhecido');
            END IF;

            chave_item := CASE
                WHEN nome_item = 'feijoada' THEN 'feijoada'
                WHEN nome_item IN ('baião de dois', 'baiao de dois') THEN 'baiao-de-dois'
                WHEN nome_item = 'carne com legumes' THEN 'carne-com-legumes'
                WHEN nome_item = 'costela cozida' THEN 'costela-cozida'
                WHEN nome_item = 'estrogonofe' THEN 'estrogonofe'
                WHEN nome_item = 'parmegiana' THEN 'parmegiana'
                WHEN nome_item = 'marmita de calabresa acebolada' THEN 'calabresa'
                WHEN nome_item IN ('marmita de filé de frango', 'marmita de file de frango') THEN 'file-frango'
                WHEN nome_item = 'marmita de omelete' THEN 'omelete'
                WHEN nome_item = 'suco de abacaxi' THEN 'suco-abacaxi'
                WHEN nome_item LIKE 'refrigerante%' OR nome_item = 'refrigerantes' THEN 'refrigerantes'
                ELSE NULL
            END;

            IF chave_item IS NULL THEN
                RAISE EXCEPTION 'O produto antigo % não está reconhecido. Atualize o catálogo do painel.',
                    coalesce(item ->> 'nome', 'desconhecido');
            END IF;

            variante := CASE
                WHEN tamanho_item IN ('P', 'M', 'G') THEN tamanho_item
                ELSE 'unico'
            END;
            chave_item := chave_item || '-' || variante;

            SELECT d.disponivel INTO disponivel_item
            FROM public.produtos_disponibilidade_v2 d
            WHERE d.chave = chave_item;

            IF NOT FOUND OR disponivel_item IS DISTINCT FROM TRUE THEN
                RAISE EXCEPTION 'O item antigo % (%) está esgotado ou sem disponibilidade cadastrada.',
                    nome_item, coalesce(tamanho_item, 'único');
            END IF;

            preco_unitario := coalesce(nullif(item ->> 'preco_unitario', '')::numeric, 0);
            IF preco_unitario <= 0 THEN
                RAISE EXCEPTION 'Preço inválido no item antigo %.', nome_item;
            END IF;
            total_item := preco_unitario * quantidade_item;
            item := jsonb_set(item, '{quantidade}', to_jsonb(quantidade_item), true);
            item := jsonb_set(item, '{preco_unitario}', to_jsonb(preco_unitario), true);
            item := jsonb_set(item, '{total}', to_jsonb(total_item), true);
        END IF;

        subtotal_calculado := subtotal_calculado + total_item;
        itens_validados := itens_validados || jsonb_build_array(item);
    END LOOP;

    -- Totais são recalculados no banco para não confiar nos valores do navegador.
    new.itens := itens_validados;
    new.subtotal := subtotal_calculado;

    IF pedido_presencial_autorizado THEN
        new.taxa_entrega := 0;
    ELSE
        new.taxa_entrega := 7.00;
    END IF;

    new.valor_total := new.subtotal + new.taxa_entrega;
    RETURN new;
END;
$function$;

-- Mantém a função inacessível por chamada direta aos papéis públicos.
-- O trigger existente continua associado à função.
REVOKE EXECUTE ON FUNCTION public.validar_pedido_maria_caru()
FROM PUBLIC, anon, authenticated;

-- Confirmação do trigger existente (consulta somente leitura).
SELECT
    event_object_table AS tabela,
    trigger_name,
    action_timing,
    event_manipulation,
    action_statement
FROM information_schema.triggers
WHERE trigger_schema = 'public'
  AND trigger_name = 'trg_validar_pedido_maria_caru';
