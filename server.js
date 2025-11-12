const express = require("express");
const bodyParser = require("body-parser");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const USERS_FILE = path.join(__dirname, "usuarios.json");

function loadUsers(){
  if(!fs.existsSync(USERS_FILE)){
    fs.writeFileSync(USERS_FILE, JSON.stringify([], null, 2));
    return [];
  }
  try { return JSON.parse(fs.readFileSync(USERS_FILE)); }
  catch(e){ return []; }
}
function saveUsers(users){ fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2)); }

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(session({ secret: "raspadinha-green-key", resave:false, saveUninitialized:true }));

function ensureLoggedIn(req,res,next){
  if(!req.session.username) return res.redirect("/");
  next();
}

// Landing
app.get("/", (req,res)=>{
  if(req.session.username) return res.redirect("/dashboard");
  res.render("index",{ error: null });
});

// register
app.post("/register",(req,res)=>{
  const { username, password } = req.body;
  if(!username || !password) return res.render("index",{ error: "Preencha usuário e senha."});
  const users = loadUsers();
  if(users.find(u=>u.username.toLowerCase()===username.toLowerCase())) return res.render("index",{ error: "Usuário já existe."});
  const hash = bcrypt.hashSync(password, 10);
  const newUser = { username, password: hash, saldo: 10.0 };
  users.push(newUser);
  saveUsers(users);
  req.session.username = username;
  req.session.saldo = newUser.saldo;
  req.session.pendingTickets = {};
  res.redirect("/dashboard");
});

// login
app.post("/login",(req,res)=>{
  const { username, password } = req.body;
  const users = loadUsers();
  const user = users.find(u=>u.username===username);
  if(!user || !bcrypt.compareSync(password, user.password)) return res.render("index",{ error: "Usuário ou senha inválidos."});
  req.session.username = user.username;
  req.session.saldo = user.saldo || 0;
  req.session.pendingTickets = {};
  res.redirect("/dashboard");
});

// dashboard
app.get("/dashboard", ensureLoggedIn, (req,res)=>{
  res.render("dashboard", { username: req.session.username, saldo: req.session.saldo || 0, msg: null });
});

// deposit (simulado)
app.post("/deposit", ensureLoggedIn, (req,res)=>{
  const valor = parseFloat(String(req.body.valor||"").replace(",", "."));
  if(isNaN(valor) || valor <= 0) return res.render("dashboard",{ username:req.session.username, saldo:req.session.saldo||0, msg:"Valor inválido" });
  req.session.saldo = (req.session.saldo||0) + valor;
  const users = loadUsers();
  const u = users.find(x=>x.username===req.session.username);
  if(u){ u.saldo = req.session.saldo; saveUsers(users); }
  res.render("dashboard",{ username:req.session.username, saldo:req.session.saldo, msg:"Depósito realizado (simulado)" });
});

// withdraw (simulado)
app.post("/withdraw", ensureLoggedIn, (req,res)=>{
  const valor = parseFloat(String(req.body.valor||"").replace(",", "."));
  if(isNaN(valor) || valor <= 0) return res.render("dashboard",{ username:req.session.username, saldo:req.session.saldo||0, msg:"Valor inválido" });
  if((req.session.saldo||0) < valor) return res.render("dashboard",{ username:req.session.username, saldo:req.session.saldo||0, msg:"Saldo insuficiente" });
  req.session.saldo = (req.session.saldo||0) - valor;
  const users = loadUsers();
  const u = users.find(x=>x.username===req.session.username);
  if(u){ u.saldo = req.session.saldo; saveUsers(users); }
  res.render("dashboard",{ username:req.session.username, saldo:req.session.saldo, msg:"Saque realizado (simulado)" });
});

// game page
app.get("/game", ensureLoggedIn, (req,res)=>{
  res.render("game",{ username:req.session.username, saldo:req.session.saldo||0 });
});

// weighted pool generation
const POOL = [
  { s: "⬛", w: 60 },
  { s: "🍌", w: 20 },
  { s: "🍒", w: 10 },
  { s: "💎", w: 5 },
  { s: "⭐", w: 3 },
  { s: "🐒", w: 2 }
];
function weightedPick(pool){
  const total = pool.reduce((acc,p)=>acc+p.w,0);
  const r = Math.random()*total;
  let cum = 0;
  for(const it of pool){
    cum += it.w;
    if(r <= cum) return it.s;
  }
  return pool[pool.length-1].s;
}

// create ticket
app.post("/ticket", ensureLoggedIn, (req,res)=>{
  const COST = 2.0;
  if((req.session.saldo||0) < COST) return res.status(400).json({ error: "Saldo insuficiente" });
  req.session.saldo -= COST;
  const symbols = Array.from({ length: 9 }, ()=> weightedPick(POOL));
  const ticketId = `${Date.now()}-${Math.random().toString(36).slice(2,9)}`;
  if(!req.session.pendingTickets) req.session.pendingTickets = {};
  req.session.pendingTickets[ticketId] = { symbols, createdAt: Date.now(), claimed:false };
  res.json({ ticketId, symbols, saldo: req.session.saldo });
});

// claim
app.post("/claim", ensureLoggedIn, (req,res)=>{
  const ticketId = req.body.ticketId;
  if(!ticketId) return res.status(400).json({ error: "ticketId required" });
  const pending = req.session.pendingTickets || {};
  const ticket = pending[ticketId];
  if(!ticket) return res.status(400).json({ error: "Ticket not found or expired" });
  if(ticket.claimed) return res.status(400).json({ error: "Ticket already claimed" });
  const counts = {};
  for(const s of ticket.symbols) counts[s] = (counts[s]||0)+1;
  let payout = 0;
  const PAYOUTS = { "🐒":1000, "⭐":200, "💎":50, "🍒":20, "🍌":5 };
  const winnerSymbol = Object.keys(counts).find(k=>counts[k] >= 3);
  if(winnerSymbol) payout = PAYOUTS[winnerSymbol] || 0;
  ticket.claimed = true;
  req.session.saldo += payout;
  const users = loadUsers();
  const user = users.find(u=>u.username===req.session.username);
  if(user){ user.saldo = req.session.saldo; saveUsers(users); }
  res.json({ won: payout>0, payout, saldo: req.session.saldo, winner: winnerSymbol || null });
});

// logout
app.post("/logout", ensureLoggedIn, (req,res)=>{
  const users = loadUsers();
  const user = users.find(u=>u.username===req.session.username);
  if(user){ user.saldo = req.session.saldo; saveUsers(users); }
  req.session.destroy(()=> res.redirect("/"));
});

app.get("/saldo", ensureLoggedIn, (req,res)=>{
  res.json({ saldo: req.session.saldo || 0, username: req.session.username });
});

app.listen(PORT, ()=> console.log(`Servidor rodando em http://localhost:${PORT}`));
