"use strict";
const SUPABASE_URL = "https://tvtusqlmioyhfwlmqtlu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_lxISwyVV1PDGm2q4vAP3KA_J_bqoi6I";
const ADMIN_EMAIL = "mariacaruloja@gmail.com";
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const brl = n => Number(n || 0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let orders = [];
const numOf = o => o._num ?? o.id;

function itemLines(items){
  if (Array.isArray(items)) return items.map(i => `${i.quantidade || 1}x ${i.nome || "Item"}${i.tamanho ? ` (${i.tamanho})` : ""} — ${brl(i.total ?? (Number(i.preco_unitario||0)*Number(i.quantidade||1)))}`).join("\n");
  return String(items || "Itens não informados");
}
function showLogin(message=""){
  document.getElementById("login-panel").hidden = false;
  document.getElementById("dashboard").hidden = true;
  document.getElementById("login-error").textContent = message;
}
function showDashboard(user){
  document.getElementById("login-panel").hidden = true;
  document.getElementById("dashboard").hidden = false;
  document.getElementById("signed-user").textContent = `Conectado como ${user.email}`;
}
const MANAGED_PRODUCTS = [
  ["feijoada", "Feijoada", ["P","M","G"]],
  ["baiao-de-dois", "Baião de dois", ["P","M","G"]],
  ["carne-com-legumes", "Carne com legumes", ["P","M","G"]],
  ["calabresa", "Marmita de calabresa acebolada", ["unico"]],
  ["file-frango", "Marmita de filé de frango", ["unico"]],
  ["omelete", "Marmita de omelete", ["unico"]],
  ["suco-abacaxi", "Suco de abacaxi", ["unico"]],
  ["refrigerantes", "Refrigerantes", ["unico"]]
];
let productAvailability = new Map();
const dayNames = ["Domingo","Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado"];
let storeConfig = null;

async function loadProductAvailability(){
  const box=document.getElementById("availability-list");
  const {data,error}=await db.from("produtos_disponibilidade_v2").select("chave, disponivel");
  if(error){box.textContent="Não foi possível carregar. Execute o arquivo SQL de atualização no Supabase e tente novamente.";return;}
  productAvailability=new Map((data||[]).map(row=>[row.chave,row.disponivel]));
  renderProductAvailability();
}
function renderProductAvailability(){
  const box=document.getElementById("availability-list");
  box.innerHTML=MANAGED_PRODUCTS.map(([key,name,sizes])=>{
    const variants=sizes.map(size=>{
      const variantKey=`${key}-${size}`;
      const available=productAvailability.get(variantKey)!==false;
      const label=size==="unico"?"Disponível":"Tamanho "+size;
      return `<button class="variant-toggle ${available?"":"off"}" type="button" data-variant-key="${variantKey}" data-next="${available?"false":"true"}">${label}: ${available?"Disponível":"ESGOTADO"}</button>`;
    }).join("");
    return `<div class="availability-product"><strong>${esc(name)}</strong><div class="availability-variants">${variants}</div></div>`;
  }).join("");
  box.querySelectorAll("[data-variant-key]").forEach(button=>button.addEventListener("click",()=>setVariantAvailability(button.dataset.variantKey,button.dataset.next==="true")));
}
async function setVariantAvailability(key,available){
  const message=document.getElementById("availability-message");
  message.textContent="Salvando alteração...";
  const {error}=await db.from("produtos_disponibilidade_v2")
    .upsert({chave:key,disponivel:available,atualizado_em:new Date().toISOString()},{onConflict:"chave"});
  if(error){
    console.error("Falha ao atualizar disponibilidade:",error);
    message.textContent="Não foi possível salvar. Confira a conexão e as permissões do Supabase: "+error.message;
    return;
  }
  productAvailability.set(key,available);
  renderProductAvailability();
  message.textContent=available?"Produto marcado como disponível.":"Produto marcado como esgotado.";

}

async function loadStoreConfig(){
  const {data,error}=await db.from("configuracao_loja").select("fechamento_manual, horarios").eq("id",true).single();
  if(error){document.getElementById("schedule-list").textContent="Execute o SQL de atualização no Supabase para configurar os horários.";return;}
  storeConfig=data;
  document.getElementById("store-manual-status").textContent=data.fechamento_manual?"Loja fechada manualmente. Ela permanecerá fechada até você clicar em Abrir loja.":"Sem fechamento manual ativo. O horário programado controla os pedidos.";
  const schedule=data.horarios||{};
  document.getElementById("schedule-list").innerHTML=dayNames.map((day,index)=>{
    const item=schedule[String(index)]||{aberto:false,inicio:"11:00",fim:"15:00"};
    return `<div class="schedule-row" data-day="${index}"><strong>${day}</strong><label><input type="checkbox" class="day-open" ${item.aberto?"checked":""}> Aberto</label><label>Abre <input type="time" class="day-start" value="${esc(item.inicio||"11:00")}"></label><label>Fecha <input type="time" class="day-end" value="${esc(item.fim||"15:00")}"></label></div>`;
  }).join("");
}
async function setManualClosure(closed){
  const message=document.getElementById("schedule-message");
  message.textContent="Atualizando estado da loja...";
  const {error}=await db.from("configuracao_loja").update({fechamento_manual:closed,atualizado_em:new Date().toISOString()}).eq("id",true);
  if(error){message.textContent="Não foi possível atualizar: "+error.message;return;}
  await loadStoreConfig();
  message.textContent=closed?"Loja fechada manualmente.":"Loja aberta manualmente. O horário programado volta a valer.";
}
document.getElementById("close-store").addEventListener("click",()=>setManualClosure(true));
document.getElementById("open-store").addEventListener("click",()=>setManualClosure(false));
document.getElementById("save-schedule").addEventListener("click",async()=>{
  const message=document.getElementById("schedule-message");
  const horarios={};
  document.querySelectorAll(".schedule-row").forEach(row=>{
    const day=row.dataset.day;
    horarios[day]={aberto:row.querySelector(".day-open").checked,inicio:row.querySelector(".day-start").value,fim:row.querySelector(".day-end").value};
  });
  for(const [day,item] of Object.entries(horarios)){
    if(item.aberto&&(!item.inicio||!item.fim||item.inicio>=item.fim)){
      message.textContent=`Confira os horários de ${dayNames[Number(day)]}. O fechamento precisa ser depois da abertura.`;return;
    }
  }
  message.textContent="Salvando horários...";
  const saveButton=document.getElementById("save-schedule");
  saveButton.disabled=true;
  const {error}=await db.from("configuracao_loja").update({horarios,atualizado_em:new Date().toISOString()}).eq("id",true);
  if(error){message.textContent="Não foi possível salvar: "+error.message;return;}
  message.textContent="Horários salvos com sucesso. O cardápio público já pode usar a nova programação.";
  await loadStoreConfig();
});

async function loadOrders(){
  const list = document.getElementById("orders-list");
  list.textContent = "Carregando pedidos...";
  const {data,error} = await db.from("pedidos").select("*").order("created_at",{ascending:false});
  if(error){ list.textContent = "Não foi possível carregar os pedidos: " + error.message; return; }
  orders = data || [];
  // Numero do pedido dentro do dia (1, 2, 3...), no horario de Sao Paulo.
  const dayKey = d => new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(d));
  const counters = {};
  [...orders].sort((a,b)=>Number(a.id)-Number(b.id)).forEach(o=>{const k=o.created_at?dayKey(o.created_at):"x";counters[k]=(counters[k]||0)+1;o._num=counters[k];});
  const todayKey = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const todayOrders = orders.filter(order => order.created_at && new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(order.created_at)) === todayKey);
  document.getElementById("count").textContent = todayOrders.length;
  document.getElementById("sum").textContent = brl(todayOrders.reduce((sum,order)=>sum+Number(order.valor_total||0),0));
  if(!orders.length){ list.textContent = "Nenhum pedido recebido ainda."; return; }
  list.innerHTML = orders.map(order => {
    const date = order.created_at ? new Date(order.created_at).toLocaleString("pt-BR") : "Data não informada";
    const items = itemLines(order.itens);
    return `<article class="order">
      <div>
        <strong>#${esc(numOf(order))} · ${esc(order.cliente || "Cliente")}</strong>
        <small>${esc(date)} · ${esc(order.status || "novo")}${order.endereco === "Retirada no balcão" ? " · PRESENCIAL / RETIRADA" : " · ONLINE"}</small>
        <small>Telefone: ${esc(order.telefone || "Não informado")}</small>
        <small>Endereço: ${esc(order.endereco || "Não informado")}</small>
        <small>Itens:<br>${esc(items).replace(/\n/g,"<br>")}</small>
        <small>Pagamento: ${esc(order.pagamento || "Não informado")}${order.troco ? " · " + esc(order.troco) : ""}</small>
        ${order.observacoes ? `<small>Observações: ${esc(order.observacoes)}</small>` : ""}
        <small>Subtotal: ${brl(order.subtotal)} · Entrega: ${brl(order.taxa_entrega)}</small>
      </div>
      <div class="actions"><strong>${brl(order.valor_total)}</strong>
        <button class="btn" type="button" onclick="${order.endereco === "Retirada no balcão" ? `printKitchenOrder(${Number(order.id)})` : `printOrder(${Number(order.id)})`}">Imprimir comanda</button>
        <button class="btn danger" type="button" onclick="deleteOrder(${Number(order.id)})">Excluir</button>
      </div>
    </article>`;
  }).join("");
}
async function deleteOrder(id){
  if(!confirm("Excluir este pedido do histórico?")) return;
  const {error} = await db.from("pedidos").delete().eq("id",id);
  if(error){alert("Não foi possível excluir: "+error.message);return;}
  await loadOrders();
}
function printOrder(id){
  const order = orders.find(o=>Number(o.id)===Number(id));
  if(!order) return;
  const win = window.open("","_blank","width=420,height=700");
  if(!win){alert("Permita pop-ups para imprimir a comanda.");return;}
  const items = esc(itemLines(order.itens)).replace(/\n/g,"<br>");
  win.onload = () => win.print();
  win.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Comanda Maria Caru</title>
  <style>@page{size:80mm auto;margin:3mm}body{width:72mm;margin:0;font:13px 'Courier New',monospace;color:#000}h2,p{text-align:center;margin:5px 0}.left{text-align:left}.line{border-top:1px dashed #000;margin:9px 0}.bold{font-weight:bold}</style>
  </head><body><h2>MARIA CARU</h2><p class="bold">PEDIDO #${esc(numOf(order))}</p><p>${esc(new Date(order.created_at).toLocaleString("pt-BR"))}</p>
  <div class="line"></div><p class="left"><b>Cliente:</b> ${esc(order.cliente)}<br><b>Telefone:</b> ${esc(order.telefone||"Não informado")}<br><b>Endereço:</b> ${esc(order.endereco||"")}</p>
  <div class="line"></div><p class="bold">ITENS DO PEDIDO</p><p class="left">${items}</p><div class="line"></div>
  <p class="left">Subtotal: ${brl(order.subtotal)}<br>Entrega: ${brl(order.taxa_entrega)}<br>Pagamento: ${esc(order.pagamento||"")}<br>${order.troco ? "Troco para: "+esc(order.troco)+"<br>" : ""}Observações: ${esc(order.observacoes||"—")}</p>
  <p class="bold">TOTAL: ${brl(order.valor_total)}</p><div class="line"></div><p>MARIA CARU · OBRIGADO!</p>
  </body></html>`);
  win.document.close();
}

function exportDailySpreadsheet(){
  if(typeof XLSX === "undefined"){alert("Não foi possível carregar o gerador de planilhas. Verifique sua conexão e tente novamente.");return;}
  const now = new Date();
  const dateKey = date => new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
  const today = dateKey(now);
  const daily = orders.filter(o => o.created_at && dateKey(new Date(o.created_at)) === today);
  if(!daily.length){alert("Ainda não há pedidos registrados hoje para exportar.");return;}
  const rows = [];
  daily.forEach(o=>{
    const items = Array.isArray(o.itens) ? o.itens : [];
    if(!items.length){rows.push({"Pedido":o.id,"Data/Hora":new Date(o.created_at).toLocaleString("pt-BR"),"Cliente":o.cliente||"","Telefone":o.telefone||"","Endereço":o.endereco||"","Produto":"","Tamanho":"","Quantidade":"","Valor unitário":"","Total do item":"","Subtotal":Number(o.subtotal||0),"Entrega":Number(o.taxa_entrega||0),"Total do pedido":Number(o.valor_total||0),"Pagamento":o.pagamento||"","Troco":o.troco||"","Observações":o.observacoes||"","Status":o.status||"novo"});return;}
    items.forEach(i=>rows.push({"Pedido":o.id,"Data/Hora":new Date(o.created_at).toLocaleString("pt-BR"),"Cliente":o.cliente||"","Telefone":o.telefone||"","Endereço":o.endereco||"","Produto":i.nome||"","Tamanho":i.tamanho||"","Quantidade":Number(i.quantidade||1),"Valor unitário":Number(i.preco_unitario||0),"Total do item":Number(i.total ?? (Number(i.preco_unitario||0)*Number(i.quantidade||1))),"Subtotal":Number(o.subtotal||0),"Entrega":Number(o.taxa_entrega||0),"Total do pedido":Number(o.valor_total||0),"Pagamento":o.pagamento||"","Troco":o.troco||"","Observações":o.observacoes||"","Status":o.status||"novo"}));
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  ws["!cols"] = [{wch:10},{wch:19},{wch:22},{wch:17},{wch:34},{wch:28},{wch:10},{wch:12},{wch:15},{wch:15},{wch:13},{wch:12},{wch:16},{wch:20},{wch:15},{wch:32},{wch:12}];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,ws,"Pedidos do dia");
  const summary = [{"Data":now.toLocaleDateString("pt-BR"),"Quantidade de pedidos":daily.length,"Faturamento total":daily.reduce((sum,o)=>sum+Number(o.valor_total||0),0),"Taxas de entrega":daily.reduce((sum,o)=>sum+Number(o.taxa_entrega||0),0)}];
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(summary),"Resumo");
  XLSX.writeFile(wb,`Maria_Caru_Pedidos_${today}.xlsx`);
}


let presencialItems = [];

// Mostra o campo de valor recebido e o cálculo do troco somente para dinheiro.
function updatePresencialCashFields(){
  const pagamento=document.getElementById("presencial-pagamento").value;
  const wrapper=document.getElementById("presencial-troco-wrap");
  const input=document.getElementById("presencial-troco");
  const card=document.getElementById("presencial-change-card");
  const isCash=pagamento==="Dinheiro";
  wrapper.hidden=!isCash;
  card.hidden=!isCash;
  input.required=isCash;
  if(!isCash) input.value="";
  updatePresencialChangePreview();
}

// Calcula em tempo real quanto deve ser devolvido ao cliente.
function updatePresencialChangePreview(){
  const input=document.getElementById("presencial-troco");
  const value=document.getElementById("presencial-troco-info");
  const note=document.getElementById("presencial-troco-note");
  if(!input||!value||!note)return;
  const total=presencialItems.reduce((sum,item)=>sum+Number(item.total||0),0);
  const recebido=Number(input.value);
  if(input.value===""){
    value.textContent="R$ 0,00";
    note.textContent="Informe quanto o cliente entregou para calcular o troco.";
  }else if(!Number.isFinite(recebido)||recebido<0){
    value.textContent="—";
    note.textContent="Informe um valor válido.";
  }else if(recebido<total){
    value.textContent="R$ 0,00";
    note.textContent=`Valor insuficiente. Faltam ${brl(total-recebido)}.`;
  }else{
    value.textContent=brl(recebido-total);
    note.textContent=`Recebido: ${brl(recebido)} · Total: ${brl(total)}`;
  }
}

document.getElementById("presencial-pagamento").addEventListener("change",updatePresencialCashFields);
document.getElementById("presencial-troco").addEventListener("input",updatePresencialChangePreview);
function getSelectedCatalogVariant(){
  const raw=document.getElementById("presencial-produto").value;
  if(!raw)return null;
  const [productId,variant]=raw.split("|");
  const product=catalogProducts.find(p=>p.id===productId);
  if(!product)return null;
  if(!catalogVariants(product).includes(variant))return null;
  return {product,variant,price:catalogPrice(product,variant)};
}
function updatePresencialPricePreview(){
  const quantity=Number(document.getElementById("presencial-quantidade").value)||1;
  const preview=document.getElementById("presencial-preco-preview");
  const selected=getSelectedCatalogVariant();
  if(!selected){preview.textContent="Selecione um produto para visualizar o preço.";return;}
  const {product,variant,price}=selected;
  const size=variant==="unico"?"":` — ${variant}`;
  preview.textContent=`${product.name}${size}: ${brl(price)} por unidade · ${quantity} un. = ${brl(price*quantity)}`;
}
document.getElementById("presencial-produto").addEventListener("change",updatePresencialPricePreview);
document.getElementById("presencial-quantidade").addEventListener("input",updatePresencialPricePreview);
function renderPresencialCart(){
  const box = document.getElementById("presencial-cart");
  const total = presencialItems.reduce((sum,item)=>sum+item.total,0);
  document.getElementById("presencial-total").textContent = `Total: ${brl(total)}`;
  updatePresencialChangePreview();
  if(!presencialItems.length){box.textContent="Nenhum item adicionado.";return;}
  box.innerHTML = presencialItems.map((item,index)=>`<div class="presencial-cart-row"><span>${item.quantidade}x ${esc(item.nome)}${item.tamanho?` (${esc(item.tamanho)})`:""} — ${brl(item.total)}</span><button class="btn danger" type="button" data-remove-presencial="${index}">Remover</button></div>`).join("");
  box.querySelectorAll("[data-remove-presencial]").forEach(btn=>btn.addEventListener("click",()=>{presencialItems.splice(Number(btn.dataset.removePresencial),1);renderPresencialCart();}));
}
document.getElementById("add-presencial-item").addEventListener("click",()=>{
  const selected=getSelectedCatalogVariant();
  const quantidade=Number(document.getElementById("presencial-quantidade").value);
  if(!selected){alert("Selecione um produto válido do catálogo.");return;}
  if(!Number.isInteger(quantidade)||quantidade<1||quantidade>99){alert("Informe uma quantidade entre 1 e 99.");return;}
  const {product,variant,price}=selected;
  const tamanho=variant==="unico"?null:variant;
  const existing=presencialItems.find(i=>i.produto_id===product.id&&i.variante===variant);
  if(existing){existing.quantidade+=quantidade;existing.total=existing.quantidade*price;}
  else presencialItems.push({produto_id:product.id,variante:variant,nome:product.name,tamanho,quantidade,preco_unitario:price,total:quantidade*price});
  document.getElementById("presencial-quantidade").value="1";
  renderPresencialCart();
  updatePresencialPricePreview();
});
function printKitchenOrder(id){
  const order=orders.find(o=>Number(o.id)===Number(id));
  if(!order)return;
  const win=window.open("","_blank","width=420,height=700");
  if(!win){alert("Permita pop-ups para imprimir a comanda. O pedido já está salvo e você pode tentar imprimir novamente pela lista.");return;}
  const date=order.created_at?new Date(order.created_at).toLocaleString("pt-BR"):new Date().toLocaleString("pt-BR");
  const items=esc(itemLines(order.itens)).replace(/\n/g,"<br>");
  win.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Comanda cozinha</title><style>@page{size:80mm auto;margin:3mm}body{width:72mm;margin:0;font:14px 'Courier New',monospace;color:#000}h2,p{text-align:center;margin:6px 0}.left{text-align:left}.line{border-top:1px dashed #000;margin:9px 0}.big{font-size:18px;font-weight:bold}</style></head><body><h2>MARIA CARU</h2><p class="big">COMANDA DA COZINHA</p><p>PEDIDO #${esc(numOf(order))}</p><p>${esc(date)}</p><div class="line"></div><p class="left"><b>Cliente:</b> ${esc(order.cliente||"Balcão")}<br><b>Retirada no balcão</b></p><div class="line"></div><p class="left big">${items}</p><div class="line"></div><p class="left"><b>Pagamento:</b> ${esc(order.pagamento||"Não informado")}<br>${order.troco?`<b>${esc(order.troco)}</b><br>`:""}<b>OBSERVAÇÕES:</b><br>${esc(order.observacoes||"—")}</p><div class="line"></div><p>MARIA CARU</p><script>window.onload=()=>window.print();<\/script></body></html>`);
  win.document.close();
}
document.getElementById("presencial-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const errorBox=document.getElementById("presencial-error");
  errorBox.textContent="";
  if(!presencialItems.length){errorBox.textContent="Adicione pelo menos um item ao pedido.";return;}
  const pagamento=document.getElementById("presencial-pagamento").value;
  if(!pagamento){errorBox.textContent="Selecione a forma de pagamento.";return;}
  const subtotal=presencialItems.reduce((sum,item)=>sum+item.total,0);
  const cashInput=document.getElementById("presencial-troco");
  const recebido=Number(cashInput.value);
  if(pagamento==="Dinheiro" && (cashInput.value==="" || !Number.isFinite(recebido) || recebido<subtotal)){
    errorBox.textContent="O valor recebido precisa ser informado e igual ou maior que o total do pedido.";
    cashInput.focus();
    updatePresencialChangePreview();
    return;
  }
  const change=pagamento==="Dinheiro" ? recebido-subtotal : null;
  const trocoRegistro=pagamento==="Dinheiro" ? `Recebido: ${brl(recebido)} | Troco: ${brl(change)}` : null;
  // Abre a janela durante o clique do usuário para evitar bloqueio de pop-up após a gravação assíncrona.
  const printWin=window.open("about:blank","_blank","width=420,height=700");
  const button=document.getElementById("save-presencial");
  button.disabled=true;button.textContent="Salvando pedido...";
  const orderPayload={cliente:document.getElementById("presencial-cliente").value.trim()||"Cliente balcão",telefone:document.getElementById("presencial-telefone").value.trim()||null,endereco:"Retirada no balcão",itens:presencialItems.map(item=>({...item})),subtotal,taxa_entrega:0,valor_total:subtotal,pagamento,troco:trocoRegistro,observacoes:document.getElementById("presencial-observacoes").value.trim()||null,status:"presencial"};
  try{
    const {data,error}=await db.from("pedidos").insert(orderPayload).select("*").single();
    if(error)throw error;
    await loadOrders();
    data._num=(orders.find(o=>Number(o.id)===Number(data.id))||{})._num;
    if(printWin){
      const order=data;
      const date=order.created_at?new Date(order.created_at).toLocaleString("pt-BR"):new Date().toLocaleString("pt-BR");
      const items=esc(itemLines(order.itens)).replace(/\n/g,"<br>");
      printWin.document.open();
      printWin.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Comanda cozinha</title><style>@page{size:80mm auto;margin:3mm}body{width:72mm;margin:0;font:14px 'Courier New',monospace;color:#000}h2,p{text-align:center;margin:6px 0}.left{text-align:left}.line{border-top:1px dashed #000;margin:9px 0}.big{font-size:18px;font-weight:bold}</style></head><body><h2>MARIA CARU</h2><p class="big">COMANDA DA COZINHA</p><p>PEDIDO #${esc(numOf(order))}</p><p>${esc(date)}</p><div class="line"></div><p class="left"><b>Cliente:</b> ${esc(order.cliente)}<br><b>Retirada no balcão</b></p><div class="line"></div><p class="left big">${items}</p><div class="line"></div><p class="left"><b>Pagamento:</b> ${esc(order.pagamento||"Não informado")}<br>${order.troco?`<b>${esc(order.troco)}</b><br>`:""}<b>OBSERVAÇÕES:</b><br>${esc(order.observacoes||"—")}</p><div class="line"></div><p>MARIA CARU</p><script>window.onload=()=>window.print();<\/script></body></html>`);
      printWin.document.close();
    }else alert("Pedido salvo! Para imprimir, use o botão Imprimir comanda na lista de pedidos.");
    presencialItems=[];renderPresencialCart();document.getElementById("presencial-form").reset();updatePresencialCashFields();updatePresencialPricePreview();
    document.getElementById("presencial-cliente").focus();
    await loadOrders();
  }catch(err){if(printWin)printWin.close();console.error(err);errorBox.textContent="Não foi possível salvar o pedido: "+(err.message||"erro desconhecido");}
  finally{button.disabled=false;button.textContent="Salvar pedido e imprimir comanda";}
});

document.getElementById("login-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const button=document.getElementById("login-button");
  const email=document.getElementById("email").value.trim().toLowerCase();
  const password=document.getElementById("password").value;
  if(email!==ADMIN_EMAIL){showLogin("Este e-mail não tem permissão para acessar o painel.");return;}
  button.disabled=true;button.textContent="Entrando...";
  const {data,error}=await db.auth.signInWithPassword({email,password});
  button.disabled=false;button.textContent="Entrar no painel";
  if(error){showLogin("Não foi possível entrar. Confira o e-mail e a senha.");return;}
  if(data.user?.email?.toLowerCase()!==ADMIN_EMAIL){
    await db.auth.signOut();showLogin("Usuário sem autorização.");return;
  }
  showDashboard(data.user);await loadProductAvailability();await loadStoreConfig();await loadOrders();await loadCatalog();
});
document.getElementById("refresh").addEventListener("click",loadOrders);
document.getElementById("export-day").addEventListener("click",exportDailySpreadsheet);
document.getElementById("logout").addEventListener("click",async()=>{await db.auth.signOut();showLogin();});
db.auth.getSession().then(async({data})=>{
  const user=data.session?.user;
  if(user?.email?.toLowerCase()===ADMIN_EMAIL){showDashboard(user);await loadProductAvailability();await loadStoreConfig();await loadOrders();await loadCatalog();}
  else showLogin();
});


// Catálogo dinâmico central (Supabase menu_products)
let catalogProducts=[];
const catalogMoney=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
function catalogPrice(p,v){return p.price_mode==='sizes'?Number(p.prices?.[v]||0):Number(p.price_single||0)}
function catalogVariants(p){return p.price_mode==='sizes'?['P','M','G']:['unico']}
function catalogPhotoUrl(path){if(!path)return '';if(/^https?:\/\//i.test(path))return path;if(path.startsWith('images/'))return path;const isUploadedObject=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.[a-z0-9]+$/i.test(path);if(!path.includes('/')&&!isUploadedObject)return `images/${path}`;return db.storage.from('menu-products').getPublicUrl(path).data.publicUrl}
async function loadCatalog(){
  const message=document.getElementById('catalog-message');
  const select=document.getElementById('presencial-produto');
  const addButton=document.getElementById('add-presencial-item');
  if(select){select.disabled=true;select.innerHTML='<option value="">Carregando catálogo...</option>';}
  if(addButton)addButton.disabled=true;
  if(message)message.textContent='Buscando produtos...';

  try{
    const request=db.from('menu_products').select('*').eq('active',true).order('sort_order').order('name');
    const timeout=new Promise((_,reject)=>setTimeout(
      ()=>reject(new Error('A consulta ao catálogo demorou mais de 15 segundos. Confira a conexão com o Supabase e tente novamente.')),
      15000
    ));
    const {data,error}=await Promise.race([request,timeout]);
    if(error)throw error;

    catalogProducts=Array.isArray(data)?data:[];
    populateInPersonProducts();
    renderCatalog();
    if(message)message.textContent=catalogProducts.length
      ? `Catálogo carregado: ${catalogProducts.length} produto(s) ativo(s).`
      : 'Nenhum produto ativo cadastrado.';
  }catch(error){
    console.error('Falha ao carregar catálogo:',error);
    catalogProducts=[];
    if(select){select.innerHTML='<option value="">Não foi possível carregar o catálogo</option>';select.disabled=true;}
    if(addButton)addButton.disabled=true;
    if(message)message.textContent='Erro ao carregar catálogo: '+(error.message||'erro desconhecido')+' Atualize a página ou tente novamente.';
    const list=document.getElementById('catalog-list');
    if(list)list.textContent='Não foi possível carregar os produtos. Verifique a conexão e tente novamente.';
    updatePresencialPricePreview();
  }
}
function renderCatalog(){const box=document.getElementById('catalog-list');if(!box){console.error('Elemento #catalog-list não encontrado no gestor.html.');return;}box.innerHTML=catalogProducts.map(p=>`<div class="availability-product catalog-item"><div class="catalog-item-main">${p.image_path?`<img src="${catalogPhotoUrl(p.image_path)}" alt="Foto de ${esc(p.name)}" loading="lazy" class="catalog-item-photo" onerror="this.style.display='none'">`:`<div class="catalog-thumb-placeholder">Sem foto</div>`}<div class="catalog-item-info"><strong>${esc(p.name)}</strong><small>${esc(p.category)} · ${p.active?'Ativo':'Inativo'} · ${p.price_mode==='sizes'?['P','M','G'].map(v=>v+': '+catalogMoney(p.prices[v])).join(' / '):catalogMoney(p.price_single)}</small></div><div class="catalog-item-actions"><button class="btn light" type="button" data-edit-product="${p.id}">Editar</button><button class="btn ${p.active?'danger':'light'}" type="button" data-toggle-product="${p.id}">${p.active?'Desativar':'Ativar'}</button></div></div><div class="availability-variants">${catalogVariants(p).map(v=>`<button class="variant-toggle" type="button" data-product="${p.id}" data-variant="${v}">Disponibilidade ${v==='unico'?'única':v}: ...</button>`).join('')}</div></div>`).join('');box.querySelectorAll('[data-edit-product]').forEach(b=>b.onclick=()=>editCatalogProduct(b.dataset.editProduct));box.querySelectorAll('[data-toggle-product]').forEach(b=>b.onclick=()=>toggleCatalogProduct(b.dataset.toggleProduct));loadCatalogAvailability();}
async function loadCatalogAvailability(){const {data,error}=await db.from('menu_product_availability').select('product_id,variant,available');if(error)return;document.querySelectorAll('[data-product][data-variant]').forEach(b=>{const row=data.find(x=>x.product_id===b.dataset.product&&x.variant===b.dataset.variant),on=row?.available!==false;b.textContent=`${b.dataset.variant==='unico'?'Único':b.dataset.variant}: ${on?'Disponível':'ESGOTADO'}`;b.classList.toggle('off',!on);b.onclick=async()=>{const {error}=await db.from('menu_product_availability').upsert({product_id:b.dataset.product,variant:b.dataset.variant,available:!on},{onConflict:'product_id,variant'});if(error){alert(error.message);return;}loadCatalogAvailability();};});}
function populateInPersonProducts(){
  const s=document.getElementById('presencial-produto');
  const addButton=document.getElementById('add-presencial-item');
  if(!s)return;
  const old=s.value;
  const activeProducts=catalogProducts.filter(p=>p.active===true);
  s.innerHTML='<option value="">Selecione um produto</option>'+activeProducts
    .flatMap(p=>catalogVariants(p).map(v=>{
      const price=catalogPrice(p,v);
      const labelVariant=v==='unico'?'':' — '+v;
      return `<option value="${p.id}|${v}">${esc(p.name)}${labelVariant} · ${catalogMoney(price)}</option>`;
    })).join('');
  s.disabled=activeProducts.length===0;
  if(addButton)addButton.disabled=activeProducts.length===0;
  if([...s.options].some(option=>option.value===old))s.value=old;
  updatePresencialPricePreview();
}
function setCatalogImagePreview(src){const wrap=document.getElementById('catalog-image-preview-wrap'),img=document.getElementById('catalog-image-preview');if(!wrap||!img)return;if(src){img.src=src;wrap.hidden=false;}else{img.removeAttribute('src');wrap.hidden=true;}}
document.getElementById('catalog-image')?.addEventListener('change',e=>{const file=e.target.files?.[0];if(!file){setCatalogImagePreview('');return;}setCatalogImagePreview(URL.createObjectURL(file));});
function editCatalogProduct(id){const p=catalogProducts.find(x=>x.id===id);if(!p)return;setCatalogImagePreview(catalogPhotoUrl(p.image_path));document.getElementById('catalog-id').value=p.id;document.getElementById('catalog-name').value=p.name;document.getElementById('catalog-category').value=p.category;document.getElementById('catalog-description').value=p.description||'';document.getElementById('catalog-mode').value=p.price_mode;document.getElementById('catalog-single').value=p.price_single||'';document.getElementById('catalog-p').value=p.prices?.P||'';document.getElementById('catalog-m').value=p.prices?.M||'';document.getElementById('catalog-g').value=p.prices?.G||'';document.getElementById('catalog-order').value=p.sort_order||100;document.getElementById('catalog-mode').dispatchEvent(new Event('change'));document.getElementById('catalog-panel').scrollIntoView({behavior:'smooth'});}
async function toggleCatalogProduct(id){const p=catalogProducts.find(x=>x.id===id);if(!p)return;const {error}=await db.from('menu_products').update({active:!p.active,updated_at:new Date().toISOString()}).eq('id',id);if(error){alert(error.message);return;}await loadCatalog();}
function slugify(s){return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');}
document.getElementById('catalog-mode')?.addEventListener('change',()=>{
  const mode=document.getElementById('catalog-mode');
  const sizesWrap=document.getElementById('catalog-sizes-wrap');
  const singleWrap=document.getElementById('catalog-single-wrap');
  if(!mode||!sizesWrap||!singleWrap)return;
  const sizes=mode.value==='sizes';
  sizesWrap.hidden=!sizes;
  ['catalog-p','catalog-m','catalog-g'].forEach(id=>{
    const field=document.getElementById(id);
    if(field)field.required=sizes;
  });
  const single=document.getElementById('catalog-single');
  if(single)single.required=!sizes;
  singleWrap.hidden=sizes;
});
document.getElementById('catalog-cancel')?.addEventListener('click',()=>{document.getElementById('catalog-form').reset();document.getElementById('catalog-id').value='';setCatalogImagePreview('');document.getElementById('catalog-mode').dispatchEvent(new Event('change'));document.getElementById('catalog-message').textContent='';});
document.getElementById('catalog-form')?.addEventListener('submit',async e=>{e.preventDefault();const msg=document.getElementById('catalog-message');msg.textContent='Salvando produto...';const id=document.getElementById('catalog-id').value,name=document.getElementById('catalog-name').value.trim(),mode=document.getElementById('catalog-mode').value;const existing=catalogProducts.find(p=>p.id===id);let image_path=existing?.image_path||null;const file=document.getElementById('catalog-image').files[0];try{if(file){const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'');const path=`${crypto.randomUUID()}.${ext}`;const {error}=await db.storage.from('menu-products').upload(path,file,{upsert:false,contentType:file.type||'image/jpeg'});if(error)throw error;image_path=path;}const payload={slug:existing?.slug||`${slugify(name)}-${Math.random().toString(36).slice(2,7)}`,name,description:document.getElementById('catalog-description').value.trim(),category:document.getElementById('catalog-category').value,price_mode:mode,price_single:mode==='single'?Number(document.getElementById('catalog-single').value):null,prices:mode==='sizes'?{P:Number(document.getElementById('catalog-p').value),M:Number(document.getElementById('catalog-m').value),G:Number(document.getElementById('catalog-g').value)}:{},image_path,sort_order:Number(document.getElementById('catalog-order').value)||100,active:existing?.active??true,updated_at:new Date().toISOString()};if(mode==='single'&&!(payload.price_single>0))throw Error('Informe um preço único válido.');if(mode==='sizes'&&Object.values(payload.prices).some(v=>!(v>0)))throw Error('Informe os preços de P, M e G.');const result=id?await db.from('menu_products').update(payload).eq('id',id):await db.from('menu_products').insert(payload);if(result.error)throw result.error;const {data:created}=await db.from('menu_products').select('id').eq('slug',payload.slug).single();const productId=id||created?.id;if(productId){for(const variant of mode==='sizes'?['P','M','G']:['unico']){const {error}=await db.from('menu_product_availability').upsert({product_id:productId,variant,available:true},{onConflict:'product_id,variant'});if(error)throw error;}}document.getElementById('catalog-form').reset();document.getElementById('catalog-id').value='';setCatalogImagePreview('');document.getElementById('catalog-mode').dispatchEvent(new Event('change'));await loadCatalog();msg.textContent='Produto salvo com sucesso. O cardápio público será atualizado automaticamente.';}catch(err){console.error(err);msg.textContent='Erro ao salvar: '+(err.message||'verifique o Supabase');}});

window.printKitchenOrder = printKitchenOrder;

// Estado inicial do campo de troco ao abrir o painel.
updatePresencialCashFields();
