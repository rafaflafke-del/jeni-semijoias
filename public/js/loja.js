const CHAVE_CARRINHO = "jeni-sacola";

function obterCarrinho() {
  try { return JSON.parse(localStorage.getItem(CHAVE_CARRINHO)) || []; }
  catch { return []; }
}

function salvarCarrinho(carrinho) {
  localStorage.setItem(CHAVE_CARRINHO, JSON.stringify(carrinho));
  atualizarCarrinho();
}

function adicionarCarrinho(id, nome, preco, imagem) {
  const carrinho = obterCarrinho();
  const existente = carrinho.find(item => item.id === id);
  if (existente) existente.quantidade += 1;
  else carrinho.push({ id, nome, preco, imagem, quantidade: 1 });
  salvarCarrinho(carrinho);
  const botao = document.getElementById("cart-count");
  if (botao) {
    botao.classList.add("bump");
    setTimeout(() => botao.classList.remove("bump"), 250);
  }
}

function alterarQuantidade(id, variacao) {
  const carrinho = obterCarrinho();
  const item = carrinho.find(p => p.id === id);
  if (!item) return;
  item.quantidade += variacao;
  salvarCarrinho(carrinho.filter(p => p.quantidade > 0));
}

function removerItem(id) {
  salvarCarrinho(obterCarrinho().filter(item => item.id !== id));
}

function atualizarCarrinho() {
  const carrinho = obterCarrinho();
  const quantidade = carrinho.reduce((soma, item) => soma + item.quantidade, 0);
  const contador = document.getElementById("cart-count");
  const lista = document.getElementById("cart-items");
  const totalEl = document.getElementById("cart-total");
  if (contador) contador.textContent = quantidade;
  if (!lista || !totalEl) return;

  if (!carrinho.length) {
    lista.innerHTML = '<p class="empty-cart">Sua sacola está vazia.</p>';
    totalEl.textContent = "R$ 0,00";
    return;
  }

  lista.innerHTML = carrinho.map(item => `
    <div class="cart-item">
      <img src="${item.imagem}" alt="">
      <div class="cart-item-info">
        <strong>${escapar(item.nome)}</strong>
        <span>${formatarMoeda(item.preco)}</span>
        <div class="quantity-control">
          <button onclick="alterarQuantidade(${item.id}, -1)">−</button>
          <span>${item.quantidade}</span>
          <button onclick="alterarQuantidade(${item.id}, 1)">+</button>
          <button class="remove-item" onclick="removerItem(${item.id})">Remover</button>
        </div>
      </div>
    </div>
  `).join("");

  const total = carrinho.reduce((soma, item) => soma + item.preco * item.quantidade, 0);
  totalEl.textContent = formatarMoeda(total);
}

function formatarMoeda(valor) {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function escapar(texto) {
  return String(texto).replace(/[&<>"']/g, caractere => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[caractere]);
}

function abrirCarrinho() {
  document.getElementById("cart-overlay")?.classList.add("visible");
  document.getElementById("cart-drawer")?.classList.add("open");
  document.body.classList.add("cart-open");
  atualizarCarrinho();
}

function fecharCarrinho() {
  document.getElementById("cart-overlay")?.classList.remove("visible");
  document.getElementById("cart-drawer")?.classList.remove("open");
  document.body.classList.remove("cart-open");
}

function avisarCheckout() {
  if (!obterCarrinho().length) {
    alert("Adicione pelo menos um produto à sua sacola.");
    return;
  }
  window.location.href = "/checkout";
}

document.addEventListener("DOMContentLoaded", atualizarCarrinho);