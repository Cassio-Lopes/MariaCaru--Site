"use strict";
const SUPABASE_URL = "https://tvtusqlmioyhfwlmqtlu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_lxISwyVV1PDGm2q4vAP3KA_J_bqoi6I";
const WHATSAPP_NUMBER = "5511916778894",
  DELIVERY_FEE = 7;
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const money = (v) =>
  Number(v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let products = [],
  availability = new Map(),
  cart = new Map(),
  storeCanOrder = false;
const productGrid = document.getElementById("product-grid");
function variantList(p) {
  return p.price_mode === "sizes" ? ["P", "M", "G"] : ["unico"];
}
function priceFor(p, v) {
  return p.price_mode === "sizes"
    ? Number(p.prices?.[v] || 0)
    : Number(p.price_single || 0);
}

function productImage(p) {
  if (!p.image_path) return "";

  const path = p.image_path.trim();

  if (/^https?:\/\//i.test(path)) return path;

  if (path.startsWith("images/")) return path;

  // Fotos enviadas pelo painel ao Supabase Storage
  const isUploadedObject =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[a-z0-9]+$/i.test(
      path,
    );

  if (isUploadedObject || path.includes("/")) {
    return db.storage.from("menu-products").getPublicUrl(path).data.publicUrl;
  }

  // Fotos antigas que permanecem na pasta images
  return `images/${path}`;
}

function renderProducts() {
  if (!products.length) {
    productGrid.innerHTML =
      '<p class="catalog-message">Nenhum produto disponível no momento.</p>';
    return;
  }
  productGrid.innerHTML = products
    .map((p) => {
      const variants = variantList(p);
      const allOff = variants.every(
        (v) => availability.get(`${p.id}:${v}`) === false,
      );
      const controls = variants
        .map((v) => {
          const price = priceFor(p, v),
            off = availability.get(`${p.id}:${v}`) === false;
          return `<button class="${p.price_mode === "sizes" ? "add-size" : "add-simple"}" type="button" data-id="${p.id}" data-variant="${v}" ${off || !storeCanOrder ? "disabled" : ""}>${p.price_mode === "sizes" ? v + " " : "Adicionar "}<b>${money(price)}</b><span>+</span></button>`;
        })
        .join("");
      const photo = productImage(p);
      return `<article class="product-card" data-category="${esc(p.category)}" data-search="${esc((p.name + " " + p.description).toLowerCase())}">${photo ? `<img src="${esc(photo)}" alt="${esc(p.name)}" loading="lazy" decoding="async" onerror="this.hidden=true;const ph=document.createElement('div');ph.className='product-image-placeholder';ph.innerHTML='<span>Maria Caru</span><small>Foto indisponível</small>';this.insertAdjacentElement('afterend',ph)">` : `<div class="product-image-placeholder" aria-label="Foto indisponível"><span>Maria Caru</span><small>${esc(p.category === "bebidas" ? "Bebida" : "Feito com carinho")}</small></div>`}<div class="product-body"><span class="product-tag">${p.price_mode === "sizes" ? "P • M • G" : money(p.price_single)}</span><h3>${esc(p.name)}</h3>${allOff ? '<span class="availability-badge">ESGOTADO</span>' : ""}<p>${esc(p.description)}</p><div class="price-list">${controls}</div></div></article>`;
    })
    .join("");
  productGrid
    .querySelectorAll("button[data-id]")
    .forEach((b) =>
      b.addEventListener("click", () =>
        addItem(b.dataset.id, b.dataset.variant),
      ),
    );
  applyFilter(
    document.querySelector(".filter-btn.active")?.dataset.filter || "todos",
  );
}
async function loadProducts() {
  const { data, error } = await db
    .from("menu_products")
    .select("*")
    .eq("active", true)
    .order("sort_order")
    .order("name");
  if (error) {
    console.error(error);
    productGrid.innerHTML =
      '<p class="catalog-message">Não foi possível carregar o cardápio. Atualize a página em instantes.</p>';
    throw error;
  }
  products = data || [];
  await loadAvailability();
  renderProducts();
}
async function loadAvailability() {
  const { data, error } = await db
    .from("menu_product_availability")
    .select("product_id,variant,available");
  if (error) throw error;
  availability = new Map(
    (data || []).map((x) => [`${x.product_id}:${x.variant}`, x.available]),
  );
}
function weekday() {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      weekday: "short",
    }).format(new Date()) === "Sun"
      ? 0
      : { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[
          new Intl.DateTimeFormat("en-US", {
            timeZone: "America/Sao_Paulo",
            weekday: "short",
          }).format(new Date())
        ],
  );
}
function withinSchedule(c) {
  if (!c || c.fechamento_manual) return false;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const v = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const d = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[
      v.weekday
    ],
    h = c.horarios?.[String(d)];
  if (!h?.aberto || !h.inicio || !h.fim) return false;
  const n = +v.hour * 60 + +v.minute,
    [sh, sm] = h.inicio.split(":").map(Number),
    [eh, em] = h.fim.split(":").map(Number);
  return n >= sh * 60 + sm && n < eh * 60 + em;
}
async function loadStoreStatus() {
  const banner = document.getElementById("store-status");
  try {
    const { data, error } = await db
      .from("configuracao_loja")
      .select("fechamento_manual,horarios")
      .eq("id", true)
      .single();
    if (error) throw error;
    storeCanOrder = withinSchedule(data);
    const days = [
      "Domingo",
      "Segunda",
      "Terça",
      "Quarta",
      "Quinta",
      "Sexta",
      "Sábado",
    ];
    document.getElementById("weekly-hours").innerHTML =
      '<strong>Horários de funcionamento</strong><div class="weekly-hours-grid">' +
      days
        .map((d, i) => {
          const x = data.horarios?.[String(i)];
          return `<div class="weekly-hours-day"><span>${d}</span><b>${x?.aberto ? esc(x.inicio) + " às " + esc(x.fim) : "Fechado"}</b></div>`;
        })
        .join("") +
      "</div>";
    banner.textContent = data.fechamento_manual
      ? "No momento estamos fechados. Voltaremos em breve!"
      : storeCanOrder
        ? "Estamos recebendo pedidos!"
        : "Estamos fora do horário de funcionamento. Confira nossos horários e volte em breve!";
    banner.classList.toggle("is-open", storeCanOrder);
    banner.classList.toggle("is-closed", !storeCanOrder);
  } catch (e) {
    storeCanOrder = false;
    banner.textContent = "Não foi possível confirmar o horário da loja.";
    banner.classList.add("is-closed");
  }
  if (products.length) renderProducts();
}
function addItem(id, variant) {
  if (!storeCanOrder) {
    alert("A loja está fechada no momento.");
    return;
  }
  const p = products.find((x) => x.id === id);
  if (!p || availability.get(`${id}:${variant}`) === false) {
    alert("Esse produto está esgotado.");
    return;
  }
  const key = `${id}:${variant}`,
    item = cart.get(key) || {
      id,
      variant,
      name: p.name,
      size: variant === "unico" ? "" : variant,
      price: priceFor(p, variant),
      qty: 0,
    };
  item.qty++;
  cart.set(key, item);
  renderCart();
}
function totalItems() {
  return [...cart.values()].reduce((s, x) => s + x.qty, 0);
}
function subtotal() {
  return [...cart.values()].reduce((s, x) => s + x.qty * x.price, 0);
}
function total() {
  return cart.size ? subtotal() + DELIVERY_FEE : 0;
}
function renderCart() {
  document.getElementById("cart-count").textContent = totalItems();
  document.getElementById("cart-total").textContent = money(total());
  document.getElementById("checkout-subtotal").textContent = money(subtotal());
  document.getElementById("delivery-fee").textContent = money(
    cart.size ? DELIVERY_FEE : 0,
  );
  document.getElementById("checkout-total").textContent = money(total());
  const box = document.getElementById("cart-summary");
  if (!cart.size) {
    box.textContent = "Seu carrinho está vazio.";
    return;
  }
  box.innerHTML = [...cart.entries()]
    .map(
      ([k, x]) =>
        `<div class="cart-row"><span>${x.qty}x ${esc(x.name)}${x.size ? " (" + x.size + ")" : ""}</span><button type="button" data-key="${k}" data-delta="-1">−</button><button type="button" data-key="${k}" data-delta="1">+</button><b>${money(x.qty * x.price)}</b></div>`,
    )
    .join("");
  box.querySelectorAll("button").forEach((b) =>
    b.addEventListener("click", () => {
      const x = cart.get(b.dataset.key);
      if (!x) return;
      x.qty += Number(b.dataset.delta);
      if (x.qty <= 0) cart.delete(b.dataset.key);
      renderCart();
    }),
  );
}
function applyFilter(filter) {
  document
    .querySelectorAll(".product-card")
    .forEach(
      (c) => (c.hidden = filter !== "todos" && c.dataset.category !== filter),
    );
}
document.querySelectorAll(".filter-btn").forEach((b) =>
  b.addEventListener("click", () => {
    document
      .querySelectorAll(".filter-btn")
      .forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    applyFilter(b.dataset.filter);
  }),
);
const modal = document.getElementById("checkout-modal");
document.getElementById("cart-open").addEventListener("click", () => {
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
});
function closeModal() {
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}
document.getElementById("close-modal").addEventListener("click", closeModal);
modal.addEventListener("click", (e) => {
  if (e.target === modal) closeModal();
});
document.getElementById("send-order").addEventListener("click", async () => {
  const btn = document.getElementById("send-order");
  if (!cart.size) {
    alert("Adicione pelo menos um produto.");
    return;
  }
  const cliente = document.getElementById("customer-name").value.trim(),
    telefone = document.getElementById("customer-phone").value.trim(),
    endereco = document.getElementById("customer-address").value.trim();
  if (!cliente || !endereco) {
    alert("Preencha seu nome e endereço.");
    return;
  }
  btn.disabled = true;
  try {
    await loadStoreStatus();
    await loadProducts();
    if (!storeCanOrder) throw Error("A loja está fechada.");
    for (const x of cart.values()) {
      const p = products.find((z) => z.id === x.id);
      if (!p || availability.get(`${x.id}:${x.variant}`) === false)
        throw Error(`${x.name} está indisponível. Atualize o carrinho.`);
    }
    const pagamento = document.getElementById("payment").value,
      troco = document.getElementById("change-for").value.trim(),
      obs = document.getElementById("notes").value.trim(),
      sub = subtotal(),
      grand = sub + DELIVERY_FEE;
    const items = [...cart.values()].map((x) => ({
      produto_id: x.id,
      variante: x.variant,
      nome: x.name,
      tamanho: x.size || null,
      quantidade: x.qty,
      preco_unitario: x.price,
      total: x.qty * x.price,
    }));
    const { error } = await db
      .from("pedidos")
      .insert({
        cliente,
        telefone: telefone || null,
        endereco,
        itens: items,
        subtotal: sub,
        taxa_entrega: DELIVERY_FEE,
        valor_total: grand,
        pagamento,
        troco: troco || null,
        observacoes: obs || null,
        status: "novo",
      });
    if (error) throw error;
    const lines = [...cart.values()].map(
      (x) =>
        `${x.qty}x ${x.name}${x.size ? " (" + x.size + ")" : ""} — ${money(x.qty * x.price)}`,
    );
    const msg = [
      "*NOVO PEDIDO — MARIA CARU*",
      "",
      `Cliente: ${cliente}`,
      `Telefone: ${telefone || "Não informado"}`,
      `Endereço: ${endereco}`,
      "",
      "*ITENS*",
      ...lines,
      "",
      `Subtotal: ${money(sub)}`,
      `Entrega: ${money(DELIVERY_FEE)}`,
      `*TOTAL: ${money(grand)}*`,
      `Pagamento: ${pagamento}`,
      troco ? `Troco: ${troco}` : "",
      obs ? `Observações: ${obs}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    cart.clear();
    renderCart();
    window.location.assign(
      `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`,
    );
  } catch (e) {
    alert(e.message || "Erro ao enviar pedido.");
    btn.disabled = false;
  }
});
(async () => {
  const results = await Promise.allSettled([loadStoreStatus(), loadProducts()]);
  for (const r of results) if (r.status === "rejected") console.error(r.reason);
})();
setInterval(loadStoreStatus, 60000);
setInterval(() => loadProducts().catch(console.error), 300000);
renderCart();
