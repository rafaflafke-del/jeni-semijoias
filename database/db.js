const fs = require('fs');
const path = require('path');
const arquivo = path.join(__dirname, 'loja.json');
const produtosIniciais = require('../data/produtos');

function ler() {
  if (!fs.existsSync(arquivo)) {
    const inicial = {
      clientes: [],
      admins: [],
      pedidos: [],
      produtos: produtosIniciais.map(p => ({ ...p, estoque: 10 }))
    };
    fs.writeFileSync(arquivo, JSON.stringify(inicial, null, 2));
  }
  const dados = JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  if (!Array.isArray(dados.admins)) dados.admins = [];
  if (!Array.isArray(dados.clientes)) dados.clientes = [];
  if (!Array.isArray(dados.pedidos)) dados.pedidos = [];
  if (!Array.isArray(dados.produtos)) dados.produtos = [];
  return dados;
}

function salvar(dados) {
  fs.writeFileSync(arquivo, JSON.stringify(dados, null, 2));
}

module.exports = { ler, salvar };
