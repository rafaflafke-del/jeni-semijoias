const express = require('express');
const path = require('path');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const db = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000;
const WHATSAPP_LOJA = '5551998822202';

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'troque-esta-chave-antes-de-publicar-a-loja',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: false, maxAge: 1000 * 60 * 60 * 8 }
}));

app.use((req, res, next) => {
  res.locals.cliente = req.session.cliente || null;
  res.locals.admin = req.session.admin || null;
  next();
});

function exigirLogin(req, res, next) {
  if (!req.session.cliente) return res.redirect('/login?proxima=checkout');
  next();
}

function exigirAdmin(req, res, next) {
  if (!req.session.admin) return res.redirect('/admin/login');
  next();
}

app.get('/', (req, res) => {
  const dados = db.ler();
  res.render('index', {
    produtos: dados.produtos,
    categorias: ['Semijoias', 'Acessórios', 'Bolsas', 'Perfumes']
  });
});

app.get('/produtos', (req, res) => {
  const dados = db.ler();
  const categoria = req.query.categoria || 'Todos';
  const busca = (req.query.busca || '').trim().toLowerCase();
  let filtrados = dados.produtos;
  if (categoria !== 'Todos') filtrados = filtrados.filter(p => p.categoria === categoria);
  if (busca) filtrados = filtrados.filter(p => (p.nome + ' ' + p.descricao + ' ' + p.categoria).toLowerCase().includes(busca));
  res.render('produtos', { produtos: filtrados, categorias: ['Todos', 'Semijoias', 'Acessórios', 'Bolsas', 'Perfumes'], categoria, busca });
});

app.get('/produto/:id', (req, res) => {
  const produto = db.ler().produtos.find(p => p.id === Number(req.params.id));
  if (!produto) return res.status(404).send('Produto não encontrado.');
  res.render('produto', { produto });
});

app.get('/cadastro', (req, res) => res.render('cadastro', { erro: null }));
app.post('/cadastro', async (req, res) => {
  const { nome, email, telefone, senha, confirmarSenha } = req.body;
  const emailLimpo = String(email || '').trim().toLowerCase();
  if (!nome || !emailLimpo || !senha || !telefone) return res.render('cadastro', { erro: 'Preencha todos os campos.' });
  if (senha.length < 6) return res.render('cadastro', { erro: 'A senha precisa ter pelo menos 6 caracteres.' });
  if (senha !== confirmarSenha) return res.render('cadastro', { erro: 'As senhas não coincidem.' });
  const dados = db.ler();
  if (dados.clientes.some(c => c.email === emailLimpo)) return res.render('cadastro', { erro: 'Este e-mail já possui cadastro. Entre na sua conta.' });
  const cliente = { id: Date.now(), nome: String(nome).trim(), email: emailLimpo, telefone: String(telefone).trim(), senha: await bcrypt.hash(senha, 10), criadoEm: new Date().toISOString() };
  dados.clientes.push(cliente);
  db.salvar(dados);
  req.session.cliente = { id: cliente.id, nome: cliente.nome, email: cliente.email };
  res.redirect('/checkout');
});

app.get('/login', (req, res) => res.render('login', { erro: null, proxima: req.query.proxima || '' }));
app.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const dados = db.ler();
  const cliente = dados.clientes.find(c => c.email === email);
  if (!cliente || !(await bcrypt.compare(req.body.senha || '', cliente.senha))) {
    return res.render('login', { erro: 'E-mail ou senha incorretos.' });
  }
  req.session.cliente = { id: cliente.id, nome: cliente.nome, email: cliente.email };
  res.redirect(req.body.proxima === 'checkout' ? '/checkout' : '/');
});

app.post('/sair', (req, res) => req.session.destroy(() => res.redirect('/')));

app.get('/checkout', exigirLogin, (req, res) => res.render('checkout', { erro: null }));
app.post('/pedidos', exigirLogin, (req, res) => {
  const itensRecebidos = Array.isArray(req.body.itens) ? req.body.itens : [];
  if (!itensRecebidos.length) return res.status(400).json({ erro: 'Sua sacola está vazia.' });
  const dados = db.ler();
  const itens = [];
  let total = 0;
  for (const recebido of itensRecebidos) {
    const produto = dados.produtos.find(p => p.id === Number(recebido.id));
    const quantidade = Math.floor(Number(recebido.quantidade));
    if (!produto || !Number.isInteger(quantidade) || quantidade < 1) return res.status(400).json({ erro: 'Há um produto inválido na sacola.' });
    if (quantidade > produto.estoque) return res.status(400).json({ erro: `Estoque insuficiente para ${produto.nome}. Disponível: ${produto.estoque}.` });
    itens.push({ produtoId: produto.id, nome: produto.nome, preco: produto.preco, quantidade });
    total += produto.preco * quantidade;
  }
  const { cep, endereco, numero, complemento, bairro, cidade, estado, pagamento } = req.body;
  if (!cep || !endereco || !numero || !bairro || !cidade || !estado || !pagamento) return res.status(400).json({ erro: 'Preencha todos os dados obrigatórios.' });
  const pedido = {
    id: 'JENI-' + Date.now(), clienteId: req.session.cliente.id,
    cliente: req.session.cliente.nome, email: req.session.cliente.email,
    telefone: dados.clientes.find(c => c.id === req.session.cliente.id)?.telefone || '',
    itens, total: Number(total.toFixed(2)),
    endereco: { cep, endereco, numero, complemento, bairro, cidade, estado },
    pagamento, status: 'Aguardando confirmação do pagamento',
    criadoEm: new Date().toISOString()
  };
  dados.pedidos.push(pedido);
  db.salvar(dados);
  const linhasItens = itens.map(item => `- ${item.quantidade}x ${item.nome}: R$ ${(item.preco * item.quantidade).toFixed(2).replace('.', ',')}`).join('\n');
  const enderecoCompleto = `${endereco}, ${numero}${complemento ? ' - ' + complemento : ''}, ${bairro}, ${cidade}/${estado} - CEP ${cep}`;
  const mensagem = `Olá! Quero confirmar meu pedido na Jeni Semijoias e Acessórios.\n\nPedido: ${pedido.id}\nCliente: ${pedido.cliente}\nTelefone: ${pedido.telefone}\n\nProdutos:\n${linhasItens}\n\nTotal: R$ ${pedido.total.toFixed(2).replace('.', ',')}\nPagamento escolhido: ${pagamento}\n\nEndereço de entrega: ${enderecoCompleto}\n\nPodemos combinar por aqui a forma de pagamento e a confirmação do pedido?`;
  res.json({ sucesso: true, pedido: pedido.id, whatsappUrl: `https://wa.me/${WHATSAPP_LOJA}?text=${encodeURIComponent(mensagem)}` });
});

app.get('/pedido/:id', exigirLogin, (req, res) => {
  const pedido = db.ler().pedidos.find(p => p.id === req.params.id && p.clienteId === req.session.cliente.id);
  if (!pedido) return res.status(404).send('Pedido não encontrado.');
  const linhasItens = pedido.itens.map(item => `- ${item.quantidade}x ${item.nome}: R$ ${(item.preco * item.quantidade).toFixed(2).replace('.', ',')}`).join('\n');
  const e = pedido.endereco;
  const mensagem = `Olá! Quero confirmar meu pedido na Jeni Semijoias e Acessórios.\n\nPedido: ${pedido.id}\nCliente: ${pedido.cliente}\nTelefone: ${pedido.telefone}\n\nProdutos:\n${linhasItens}\n\nTotal: R$ ${pedido.total.toFixed(2).replace('.', ',')}\nPagamento escolhido: ${pedido.pagamento}\n\nEndereço de entrega: ${e.endereco}, ${e.numero}${e.complemento ? ' - ' + e.complemento : ''}, ${e.bairro}, ${e.cidade}/${e.estado} - CEP ${e.cep}\n\nPodemos combinar por aqui a forma de pagamento e a confirmação do pedido?`;
  const whatsappUrl = `https://wa.me/${WHATSAPP_LOJA}?text=${encodeURIComponent(mensagem)}`;
  res.render('pedido', { pedido, whatsappUrl });
});

app.get('/minha-conta/pedidos', exigirLogin, (req, res) => {
  const pedidos = db.ler().pedidos.filter(p => p.clienteId === req.session.cliente.id).reverse();
  res.render('meus-pedidos', { pedidos });
});


app.get('/admin', (req, res) => {
  const dados = db.ler();
  if (!dados.admins.length) return res.redirect('/admin/configurar');
  if (!req.session.admin) return res.redirect('/admin/login');
  res.redirect('/admin/painel');
});

app.get('/admin/configurar', (req, res) => {
  const dados = db.ler();
  if (dados.admins.length) return res.redirect('/admin/login');
  res.render('admin-configurar', { erro: null });
});

app.post('/admin/configurar', async (req, res) => {
  const dados = db.ler();
  if (dados.admins.length) return res.redirect('/admin/login');
  const nome = String(req.body.nome || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const senha = String(req.body.senha || '');
  const confirmarSenha = String(req.body.confirmarSenha || '');
  if (!nome || !email || !senha || !confirmarSenha) return res.render('admin-configurar', { erro: 'Preencha todos os campos.' });
  if (senha.length < 8) return res.render('admin-configurar', { erro: 'Use uma senha com pelo menos 8 caracteres.' });
  if (senha !== confirmarSenha) return res.render('admin-configurar', { erro: 'As senhas não coincidem.' });
  dados.admins.push({ id: Date.now(), nome, email, senha: await bcrypt.hash(senha, 12), criadoEm: new Date().toISOString() });
  db.salvar(dados);
  req.session.admin = { id: dados.admins[0].id, nome, email };
  res.redirect('/admin/painel');
});

app.get('/admin/login', (req, res) => {
  const dados = db.ler();
  if (!dados.admins.length) return res.redirect('/admin/configurar');
  res.render('admin-login', { erro: null });
});

app.post('/admin/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const admin = db.ler().admins.find(a => a.email === email);
  if (!admin || !(await bcrypt.compare(req.body.senha || '', admin.senha))) {
    return res.render('admin-login', { erro: 'E-mail ou senha incorretos.' });
  }
  req.session.admin = { id: admin.id, nome: admin.nome, email: admin.email };
  res.redirect('/admin/painel');
});

app.post('/admin/sair', (req, res) => {
  delete req.session.admin;
  res.redirect('/admin/login');
});

app.get('/admin/painel', exigirAdmin, (req, res) => {
  const dados = db.ler();
  const pedidosRecentes = [...dados.pedidos].reverse().slice(0, 6);
  const totalVendido = dados.pedidos
    .filter(p => p.status === 'Pagamento confirmado')
    .reduce((soma, p) => soma + p.total, 0);
  res.render('admin-painel', {
    totalProdutos: dados.produtos.length,
    totalPedidos: dados.pedidos.length,
    produtosEstoqueCritico: dados.produtos.filter(p => Number(p.estoque) <= 1),
    pedidosRecentes,
    totalVendido
  });
});

app.get('/admin/produtos', exigirAdmin, (req, res) => {
  const produtos = db.ler().produtos;
  res.render('admin-produtos', { produtos, produtosEstoqueCritico: produtos.filter(p => Number(p.estoque) <= 1) });
});

app.get('/admin/produtos/novo', exigirAdmin, (req, res) => {
  res.render('admin-produto-form', { produto: null, erro: null, acao: 'novo' });
});

app.post('/admin/produtos', exigirAdmin, (req, res) => {
  const { nome, categoria, preco, estoque, descricao, imagem } = req.body;
  const precoNumero = Number(String(preco).replace(',', '.'));
  const estoqueNumero = Number(estoque);
  if (!nome || !['Semijoias', 'Acessórios', 'Bolsas', 'Perfumes'].includes(categoria) ||
      !Number.isFinite(precoNumero) || precoNumero <= 0 ||
      !Number.isInteger(estoqueNumero) || estoqueNumero < 0 || !imagem) {
    return res.render('admin-produto-form', { produto: req.body, erro: 'Confira nome, categoria, preço, estoque e endereço da imagem.', acao: 'novo' });
  }
  const dados = db.ler();
  dados.produtos.push({
    id: Date.now(),
    nome: String(nome).trim(),
    categoria,
    preco: Number(precoNumero.toFixed(2)),
    estoque: estoqueNumero,
    descricao: String(descricao || '').trim(),
    imagem: String(imagem).trim()
  });
  db.salvar(dados);
  res.redirect('/admin/produtos');
});

app.get('/admin/produtos/:id/editar', exigirAdmin, (req, res) => {
  const produto = db.ler().produtos.find(p => p.id === Number(req.params.id));
  if (!produto) return res.status(404).send('Produto não encontrado.');
  res.render('admin-produto-form', { produto, erro: null, acao: 'editar' });
});

app.post('/admin/produtos/:id', exigirAdmin, (req, res) => {
  const dados = db.ler();
  const produto = dados.produtos.find(p => p.id === Number(req.params.id));
  if (!produto) return res.status(404).send('Produto não encontrado.');
  const { nome, categoria, preco, estoque, descricao, imagem } = req.body;
  const precoNumero = Number(String(preco).replace(',', '.'));
  const estoqueNumero = Number(estoque);
  if (!nome || !['Semijoias', 'Acessórios', 'Bolsas', 'Perfumes'].includes(categoria) ||
      !Number.isFinite(precoNumero) || precoNumero <= 0 ||
      !Number.isInteger(estoqueNumero) || estoqueNumero < 0 || !imagem) {
    return res.render('admin-produto-form', { produto: { ...produto, ...req.body }, erro: 'Confira nome, categoria, preço, estoque e endereço da imagem.', acao: 'editar' });
  }
  Object.assign(produto, {
    nome: String(nome).trim(), categoria,
    preco: Number(precoNumero.toFixed(2)), estoque: estoqueNumero,
    descricao: String(descricao || '').trim(), imagem: String(imagem).trim()
  });
  db.salvar(dados);
  res.redirect('/admin/produtos');
});

app.post('/admin/produtos/:id/excluir', exigirAdmin, (req, res) => {
  const dados = db.ler();
  dados.produtos = dados.produtos.filter(p => p.id !== Number(req.params.id));
  db.salvar(dados);
  res.redirect('/admin/produtos');
});

app.get('/admin/pedidos', exigirAdmin, (req, res) => {
  res.render('admin-pedidos', { pedidos: [...db.ler().pedidos].reverse() });
});

app.post('/admin/pedidos/:id/status', exigirAdmin, (req, res) => {
  const dados = db.ler();
  const pedido = dados.pedidos.find(p => p.id === req.params.id);
  if (!pedido) return res.status(404).send('Pedido não encontrado.');
  const statusNovo = String(req.body.status || '');
  const statusPermitidos = ['Aguardando confirmação do pagamento', 'Pagamento confirmado', 'Em preparação', 'Enviado', 'Concluído', 'Cancelado'];
  if (!statusPermitidos.includes(statusNovo)) return res.redirect('/admin/pedidos');

  if (statusNovo === 'Pagamento confirmado' && !pedido.estoqueBaixado) {
    for (const item of pedido.itens) {
      const produto = dados.produtos.find(p => p.id === item.produtoId);
      if (!produto || produto.estoque < item.quantidade) {
        return res.redirect('/admin/pedidos?erro=estoque');
      }
    }
    for (const item of pedido.itens) {
      const produto = dados.produtos.find(p => p.id === item.produtoId);
      produto.estoque -= item.quantidade;
    }
    pedido.estoqueBaixado = true;
  }

  if (statusNovo === 'Cancelado' && pedido.estoqueBaixado) {
    for (const item of pedido.itens) {
      const produto = dados.produtos.find(p => p.id === item.produtoId);
      if (produto) produto.estoque += item.quantidade;
    }
    pedido.estoqueBaixado = false;
  }

  pedido.status = statusNovo;
  db.salvar(dados);
  res.redirect('/admin/pedidos');
});

app.listen(PORT, () => console.log(`Jeni Loja rodando em http://localhost:${PORT}`));
