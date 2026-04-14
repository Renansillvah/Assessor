import { useState, useRef, useEffect } from "react";

const CAT_COLORS={"Alimentação":"#22c55e","Transporte":"#3b82f6","Saúde":"#f43f5e","Lazer":"#a855f7","Compras":"#f97316","Moradia":"#eab308","Educação":"#06b6d4","Outros":"#6b7280"};
const CAT_ICONS={"Alimentação":"🍽️","Transporte":"🚗","Saúde":"💊","Lazer":"🎉","Compras":"🛍️","Moradia":"🏠","Educação":"📚","Outros":"📌"};
const DEBT_TYPES=["Cartão","Empréstimo","Outros"];
const DEBT_ICONS={"Cartão":"💳","Empréstimo":"🏦","Outros":"📌"};
const REC_CATS=["Salário","Freela / Serviço","Aluguel","Venda","Investimento","Outros"];
const REC_ICONS={"Salário":"💼","Freela / Serviço":"🛠️","Aluguel":"🏘️","Venda":"🛒","Investimento":"📈","Outros":"💵"};

const fmt = v => Number(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const fmtDate = ts => new Date(ts).toLocaleDateString("pt-BR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"});
const fmtMonth = (y,m) => new Date(y,m,1).toLocaleDateString("pt-BR",{month:"long",year:"numeric"});
const fmtMonthShort = (y,m) => new Date(y,m,1).toLocaleDateString("pt-BR",{month:"short",year:"2-digit"});
const monthEnd = (y,m) => new Date(y,m+1,0,23,59,59,999).getTime();
const daysUntil = d => d ? Math.ceil((new Date(d).getTime()-Date.now())/86400000) : null;

function getLast6() {
  const n = new Date();
  return Array.from({length:6},(_,i)=>{
    const d=new Date(n.getFullYear(),n.getMonth()-(5-i),1);
    return {year:d.getFullYear(),month:d.getMonth()};
  });
}
function getNextMonth() {
  const n=new Date(); const d=new Date(n.getFullYear(),n.getMonth()+1,1);
  return {year:d.getFullYear(),month:d.getMonth(),key:`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`};
}
function currentMonthKey() {
  const n=new Date();
  return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,"0")}`;
}

function computeSummary(periodo, expenses, receitas, debts) {
  const now = new Date();
  let year=now.getFullYear(), month=now.getMonth(), label="Mês atual";

  if (periodo && periodo !== "atual" && periodo !== "geral" && periodo.match(/^\d{4}-\d{2}$/)) {
    const [y,m] = periodo.split("-").map(Number);
    year=y; month=m-1;
    label=fmtMonth(year,month);
  } else if (periodo === "geral") {
    label="Geral (tudo)";
  } else {
    label=fmtMonth(year,month);
  }

  if (periodo === "geral") {
    const expTotal=expenses.reduce((s,e)=>s+(e.valor||0),0);
    const recTotal=receitas.filter(r=>r.tipo==="Realizada").reduce((s,r)=>s+r.valor,0);
    const debtPayTotal=debts.flatMap(d=>d.pagamentos).reduce((s,p)=>s+p.valor,0);
    const debtRem=debts.reduce((sum,d)=>sum+Math.max(0,d.total-d.pagamentos.reduce((s,p)=>s+p.valor,0)),0);
    const byCatL=expenses.reduce((a,e)=>({...a,[e.categoria]:(a[e.categoria]||0)+(e.valor||0)}),{});
    return {label,expTotal,recTotal,debtPayTotal,debtRem,topCats:Object.entries(byCatL).sort((a,b)=>b[1]-a[1]).slice(0,3),saldo:recTotal-expTotal};
  }

  const start=new Date(year,month,1).getTime();
  const end=monthEnd(year,month);
  const expTotal=expenses.filter(e=>e.ts>=start&&e.ts<=end).reduce((s,e)=>s+(e.valor||0),0);
  const recTotal=receitas.filter(r=>r.tipo==="Realizada"&&r.ts>=start&&r.ts<=end).reduce((s,r)=>s+r.valor,0);
  const debtPayTotal=debts.flatMap(d=>d.pagamentos).filter(p=>p.ts>=start&&p.ts<=end).reduce((s,p)=>s+p.valor,0);
  const debtRem=debts.filter(d=>d.ts<=end).reduce((sum,d)=>sum+Math.max(0,d.total-d.pagamentos.filter(p=>p.ts<=end).reduce((s,p)=>s+p.valor,0)),0);
  const byCatL=expenses.filter(e=>e.ts>=start&&e.ts<=end).reduce((a,e)=>({...a,[e.categoria]:(a[e.categoria]||0)+(e.valor||0)}),{});
  return {label,expTotal,recTotal,debtPayTotal,debtRem,topCats:Object.entries(byCatL).sort((a,b)=>b[1]-a[1]).slice(0,3),saldo:recTotal-expTotal};
}

async function saveAll(expenses,debts,receitas) {
  if (!window.storage) return false;
  try {
    await window.storage.set("assessor_v3",JSON.stringify({expenses,debts,receitas}));
    return true;
  } catch(e) { console.error("Erro ao salvar:",e); return false; }
}
async function loadAll() {
  if (!window.storage) return {expenses:[],debts:[],receitas:[]};
  for (const k of ["assessor_v3","assessor_v2","assessor_data"]) {
    try {
      const r = await window.storage.get(k);
      if (r?.value) {
        const d=JSON.parse(r.value);
        return {expenses:d.expenses||[],debts:d.debts||[],receitas:d.receitas||[]};
      }
    } catch(e) { /* key not found, try next */ }
  }
  return {expenses:[],debts:[],receitas:[]};
}

async function parseMessage(text) {
  const now = new Date();
  const mesAtual = now.toLocaleDateString("pt-BR",{month:"long",year:"numeric"});
  const anoMesAtual = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;
  const proximoMes = new Date(now.getFullYear(),now.getMonth()+1,1);
  const anoMesProximo = `${proximoMes.getFullYear()}-${String(proximoMes.getMonth()+1).padStart(2,"0")}`;

  const res = await fetch("https://api.anthropic.com/v1/messages",{
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({
      model:"claude-sonnet-4-20250514", max_tokens:800,
      system:`Você é Meu Assessor, assistente financeiro pessoal brasileiro. Hoje é ${mesAtual} (${anoMesAtual}).
Analise a mensagem e identifique o que o usuário quer. Responda SOMENTE JSON válido sem markdown:
{
  "acoes": [
    {"tipo":"TIPO","dados":{...}}
  ],
  "resposta": "frase curta e amigável confirmando"
}

TIPOS DE AÇÃO:

"gasto" - gastou, comprou, pagou, almoçou, etc:
{"descricao":"texto curto","valor":0.00,"categoria":"Alimentação|Transporte|Saúde|Lazer|Compras|Moradia|Educação|Outros","emoji":"🎯"}

"receita" - recebeu, ganhou, entrou dinheiro, vai receber, salário:
{"desc":"texto curto","cat":"Salário|Freela / Serviço|Aluguel|Venda|Investimento|Outros","valor":0.00,"tipoRec":"Realizada|Prevista","mesPrev":"${anoMesAtual} se Realizada ou YYYY-MM se Prevista"}

"divida" - deve, tem dívida, tem débito, fez empréstimo:
{"nome":"nome da dívida","tipoDivida":"Cartão|Empréstimo|Outros","total":0.00,"credor":""}

"resumo" - resumo, balanço, como foi, me mostra, como estou:
{"periodo":"${anoMesAtual} para mês atual | YYYY-MM para mês específico | geral para tudo"}

"saldo" - quanto tenho, saldo, sobrou, situação:
{"periodo":"${anoMesAtual}"}

Pode ter múltiplas ações. Ex: "recebi 500 e gastei 50 em almoço" → 2 ações.
Se nada identificado: acoes:[] e explique como usar.`,
      messages:[{role:"user",content:text}]
    })
  });
  const d = await res.json();
  return JSON.parse((d.content?.[0]?.text||"{}").replace(/```json|```/g,"").trim());
}

// ─── DebtFormModal ────────────────────────────────────────────────────────────
function DebtFormModal({onClose,onSave,initial=null}) {
  const isEdit=!!initial;
  const [nome,setNome]=useState(initial?.nome||"");
  const [tipo,setTipo]=useState(initial?.tipo||"Cartão");
  const [total,setTotal]=useState(initial?.total?String(initial.total):"");
  const [credor,setCredor]=useState(initial?.credor||"");
  const [venc,setVenc]=useState(initial?.vencimento||"");
  const [usaParc,setUsaParc]=useState(!!initial?.parcelas);
  const [nParc,setNParc]=useState(initial?.parcelas?.total?String(initial.parcelas.total):"");
  const [vParc,setVParc]=useState(initial?.parcelas?.valor?String(initial.parcelas.valor):"");
  const inp={width:"100%",background:"#0f172a",border:"1px solid #475569",borderRadius:8,padding:"8px 12px",color:"#f1f5f9",fontSize:14,outline:"none"};
  function save(){
    if(!nome.trim()||!total)return;
    onSave({nome:nome.trim(),tipo,credor:credor.trim(),total:parseFloat(total),vencimento:venc,parcelas:usaParc&&nParc&&vParc?{total:parseInt(nParc),valor:parseFloat(vParc)}:null});
    onClose();
  }
  return (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.82)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:16,overflowY:"auto"}}>
      <div style={{background:"#1e293b",borderRadius:16,padding:20,width:"100%",maxWidth:420,border:"1px solid #334155",margin:"auto"}}>
        <div style={{fontSize:14,fontWeight:700,marginBottom:13,color:"#f8fafc"}}>{isEdit?"✏️ Editar Dívida":"➕ Nova Dívida"}</div>
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3}}>Nome *</label>
        <input value={nome} onChange={e=>setNome(e.target.value)} placeholder="Ex: Nubank fatura" style={{...inp,marginBottom:9}}/>
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:4}}>Tipo *</label>
        <div style={{display:"flex",gap:5,marginBottom:9}}>
          {DEBT_TYPES.map(t=>(
            <button key={t} onClick={()=>setTipo(t)} style={{flex:1,padding:"7px 0",borderRadius:8,border:`1px solid ${tipo===t?"#10b981":"#475569"}`,background:tipo===t?"rgba(16,185,129,0.15)":"#0f172a",color:tipo===t?"#10b981":"#94a3b8",cursor:"pointer",fontSize:12,fontWeight:tipo===t?700:400}}>
              {DEBT_ICONS[t]} {t}
            </button>
          ))}
        </div>
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3}}>Valor total (R$) *</label>
        <input type="number" value={total} onChange={e=>setTotal(e.target.value)} placeholder="0,00" style={{...inp,marginBottom:9}}/>
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3}}>Credor (opcional)</label>
        <input value={credor} onChange={e=>setCredor(e.target.value)} placeholder="Banco, pessoa..." style={{...inp,marginBottom:9}}/>
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3}}>Vencimento (opcional)</label>
        <input type="date" value={venc} onChange={e=>setVenc(e.target.value)} style={{...inp,marginBottom:11,colorScheme:"dark"}}/>
        <label style={{display:"flex",alignItems:"center",gap:7,cursor:"pointer",fontSize:12,color:"#94a3b8",marginBottom:usaParc?9:14}}>
          <input type="checkbox" checked={usaParc} onChange={e=>setUsaParc(e.target.checked)} style={{accentColor:"#10b981",width:14,height:14}}/> 📦 Parcelado
        </label>
        {usaParc&&(
          <div style={{display:"flex",gap:7,marginBottom:14}}>
            <div style={{flex:1}}>
              <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3}}>Nº parcelas</label>
              <input type="number" value={nParc} onChange={e=>setNParc(e.target.value)} placeholder="12" style={inp}/>
            </div>
            <div style={{flex:1}}>
              <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3}}>Valor/parcela</label>
              <input type="number" value={vParc} onChange={e=>setVParc(e.target.value)} placeholder="150,00" style={inp}/>
            </div>
          </div>
        )}
        <div style={{display:"flex",gap:7}}>
          <button onClick={onClose} style={{flex:1,padding:"9px 0",background:"#334155",border:"none",borderRadius:8,color:"#94a3b8",cursor:"pointer",fontSize:13}}>Cancelar</button>
          <button onClick={save} style={{flex:1,padding:"9px 0",background:"#10b981",border:"none",borderRadius:8,color:"#fff",cursor:"pointer",fontSize:13,fontWeight:700}}>{isEdit?"Atualizar":"Salvar"}</button>
        </div>
      </div>
    </div>
  );
}

function PayModal({debt,onClose,onSave}) {
  const pago=debt.pagamentos.reduce((s,p)=>s+p.valor,0);
  const [valor,setValor]=useState(debt.parcelas?.valor?String(debt.parcelas.valor):"");
  const [obs,setObs]=useState("");
  const inp={width:"100%",background:"#0f172a",border:"1px solid #475569",borderRadius:8,padding:"8px 12px",color:"#f1f5f9",fontSize:14,outline:"none"};
  function save(){const v=parseFloat(valor);if(!v||v<=0)return;onSave(debt.id,{id:Date.now(),valor:v,obs:obs.trim(),ts:Date.now()});onClose();}
  return (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.82)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
      <div style={{background:"#1e293b",borderRadius:16,padding:20,width:"100%",maxWidth:420,border:"1px solid #334155"}}>
        <div style={{fontSize:14,fontWeight:700,marginBottom:3,color:"#f8fafc"}}>💰 Registrar Pagamento</div>
        <div style={{fontSize:12,color:"#64748b",marginBottom:12}}>{debt.nome} · falta {fmt(debt.total-pago)}</div>
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3}}>Valor pago (R$) *</label>
        <input type="number" value={valor} onChange={e=>setValor(e.target.value)} placeholder="0,00" style={{...inp,marginBottom:4}}/>
        {debt.parcelas&&<div style={{fontSize:10,color:"#6b7280",marginBottom:8}}>💡 Parcela: {fmt(debt.parcelas.valor)}</div>}
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3,marginTop:4}}>Observação (opcional)</label>
        <input value={obs} onChange={e=>setObs(e.target.value)} placeholder="Ex: parcela de abril" style={{...inp,marginBottom:14}}/>
        <div style={{display:"flex",gap:7}}>
          <button onClick={onClose} style={{flex:1,padding:"9px 0",background:"#334155",border:"none",borderRadius:8,color:"#94a3b8",cursor:"pointer",fontSize:13}}>Cancelar</button>
          <button onClick={save} style={{flex:1,padding:"9px 0",background:"#3b82f6",border:"none",borderRadius:8,color:"#fff",cursor:"pointer",fontSize:13,fontWeight:700}}>Paguei!</button>
        </div>
      </div>
    </div>
  );
}

function ReceitaModal({onClose,onSave}) {
  const [desc,setDesc]=useState(""); const [cat,setCat]=useState("Salário");
  const [valor,setValor]=useState(""); const [tipo,setTipo]=useState("Realizada");
  const [mes,setMes]=useState(currentMonthKey());
  const inp={width:"100%",background:"#0f172a",border:"1px solid #475569",borderRadius:8,padding:"8px 12px",color:"#f1f5f9",fontSize:14,outline:"none"};
  function save(){
    if(!desc.trim()||!valor)return;
    onSave({id:Date.now(),desc:desc.trim(),cat,valor:parseFloat(valor),tipo,mesPrev:tipo==="Prevista"?mes:null,ts:Date.now()});
    onClose();
  }
  return (
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.82)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:16,overflowY:"auto"}}>
      <div style={{background:"#1e293b",borderRadius:16,padding:20,width:"100%",maxWidth:420,border:"1px solid #334155",margin:"auto"}}>
        <div style={{fontSize:14,fontWeight:700,marginBottom:13,color:"#f8fafc"}}>💰 Registrar Receita</div>
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3}}>Descrição / Fonte *</label>
        <input value={desc} onChange={e=>setDesc(e.target.value)} placeholder="Ex: Salário empresa X, Freela..." style={{...inp,marginBottom:9}}/>
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:4}}>Categoria</label>
        <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:9}}>
          {REC_CATS.map(c=>(
            <button key={c} onClick={()=>setCat(c)} style={{padding:"4px 8px",borderRadius:14,fontSize:11,border:`1px solid ${cat===c?"#10b981":"#475569"}`,background:cat===c?"rgba(16,185,129,0.15)":"#0f172a",color:cat===c?"#10b981":"#94a3b8",cursor:"pointer",fontWeight:cat===c?700:400}}>
              {REC_ICONS[c]} {c}
            </button>
          ))}
        </div>
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3}}>Valor (R$) *</label>
        <input type="number" value={valor} onChange={e=>setValor(e.target.value)} placeholder="0,00" style={{...inp,marginBottom:9}}/>
        <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:4}}>Tipo</label>
        <div style={{display:"flex",gap:6,marginBottom:tipo==="Prevista"?9:14}}>
          {["Realizada","Prevista"].map(t=>(
            <button key={t} onClick={()=>setTipo(t)} style={{flex:1,padding:"7px 0",borderRadius:8,border:`1px solid ${tipo===t?(t==="Realizada"?"#22c55e":"#3b82f6"):"#475569"}`,background:tipo===t?(t==="Realizada"?"rgba(34,197,94,0.15)":"rgba(59,130,246,0.15)"):"#0f172a",color:tipo===t?(t==="Realizada"?"#22c55e":"#93c5fd"):"#94a3b8",cursor:"pointer",fontSize:12,fontWeight:tipo===t?700:400}}>
              {t==="Realizada"?"✅ Já recebi":"🔮 Vou receber"}
            </button>
          ))}
        </div>
        {tipo==="Prevista"&&(
          <>
            <label style={{fontSize:11,color:"#94a3b8",display:"block",marginBottom:3}}>Mês previsto</label>
            <input type="month" value={mes} onChange={e=>setMes(e.target.value)} style={{...inp,marginBottom:14,colorScheme:"dark"}}/>
          </>
        )}
        <div style={{display:"flex",gap:7}}>
          <button onClick={onClose} style={{flex:1,padding:"9px 0",background:"#334155",border:"none",borderRadius:8,color:"#94a3b8",cursor:"pointer",fontSize:13}}>Cancelar</button>
          <button onClick={save} style={{flex:1,padding:"9px 0",background:"#22c55e",border:"none",borderRadius:8,color:"#fff",cursor:"pointer",fontSize:13,fontWeight:700}}>Salvar</button>
        </div>
      </div>
    </div>
  );
}

// ─── Summary Card (in chat) ───────────────────────────────────────────────────
function SummaryCard({data}) {
  return (
    <div style={{marginTop:8,background:"rgba(99,102,241,0.1)",border:"1px solid rgba(99,102,241,0.3)",borderRadius:10,padding:"10px 12px"}}>
      <div style={{fontSize:12,fontWeight:700,color:"#a5b4fc",marginBottom:8}}>📊 {data.label}</div>
      <div style={{display:"flex",justifyContent:"space-between",marginBottom:8,gap:4}}>
        {[
          {l:"Receitas",v:data.recTotal,c:"#22c55e"},
          {l:"Gastos",v:data.expTotal,c:"#f97316"},
          {l:"Dívida",v:data.debtRem,c:"#f43f5e"},
        ].map(x=>(
          <div key={x.l} style={{textAlign:"center",flex:1}}>
            <div style={{fontSize:9,color:"#6b7280"}}>{x.l}</div>
            <div style={{fontSize:12,fontWeight:700,color:x.c}}>{fmt(x.v)}</div>
          </div>
        ))}
      </div>
      <div style={{borderTop:"1px solid rgba(99,102,241,0.2)",paddingTop:7,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div>
          <div style={{fontSize:9,color:"#6b7280"}}>Saldo (receitas − gastos)</div>
          <div style={{fontSize:14,fontWeight:800,color:data.saldo>=0?"#22c55e":"#f43f5e"}}>{fmt(data.saldo)}</div>
        </div>
        <div style={{fontSize:18}}>{data.saldo>=0?"😊":"😬"}</div>
      </div>
      {data.topCats.length>0&&(
        <div style={{marginTop:7,borderTop:"1px solid rgba(99,102,241,0.2)",paddingTop:7}}>
          <div style={{fontSize:9,color:"#6b7280",marginBottom:4}}>TOP GASTOS</div>
          {data.topCats.map(([cat,val])=>(
            <div key={cat} style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:2}}>
              <span style={{color:"#94a3b8"}}>{CAT_ICONS[cat]} {cat}</span>
              <span style={{color:CAT_COLORS[cat]||"#f97316",fontWeight:600}}>{fmt(val)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BackupModal({onClose, gerarBackup, restaurarBackup}) {
  const [tab,setTab]=useState("export");
  const [codigo,setCodigo]=useState("");
  const [copiado,setCopiado]=useState(false);
  const [erro,setErro]=useState(false);
  const [ok,setOk]=useState(false);
  const bck=gerarBackup();

  function copiar(){
    navigator.clipboard.writeText(bck).then(()=>{setCopiado(true);setTimeout(()=>setCopiado(false),2000);}).catch(()=>{setCopiado(false);});
  }
  function restaurar(){
    const res=restaurarBackup(codigo);
    if(res){setOk(true);setTimeout(()=>onClose(),1500);}
    else setErro(true);
  }

  const inp={width:"100%",background:"#0f172a",border:"1px solid #475569",borderRadius:8,padding:"8px 12px",color:"#f1f5f9",fontSize:12,outline:"none"};
  return(
    <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.85)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
      <div style={{background:"#1e293b",borderRadius:16,padding:20,width:"100%",maxWidth:420,border:"1px solid #334155"}}>
        <div style={{fontSize:14,fontWeight:700,marginBottom:13,color:"#f8fafc"}}>💾 Backup dos seus dados</div>
        <div style={{display:"flex",gap:6,marginBottom:14}}>
          {[["export","📤 Exportar"],["import","📥 Restaurar"]].map(([t,l])=>(
            <button key={t} onClick={()=>setTab(t)} style={{flex:1,padding:"7px 0",borderRadius:8,border:`1px solid ${tab===t?"#10b981":"#475569"}`,background:tab===t?"rgba(16,185,129,0.15)":"#0f172a",color:tab===t?"#10b981":"#94a3b8",cursor:"pointer",fontSize:12,fontWeight:tab===t?700:400}}>{l}</button>
          ))}
        </div>

        {tab==="export"&&(
          <div>
            <div style={{fontSize:11,color:"#94a3b8",marginBottom:8}}>Copie esse código e salve no bloco de notas do seu celular. Use pra restaurar se perder os dados.</div>
            <textarea readOnly value={bck} rows={5} style={{...inp,resize:"none",fontSize:10,marginBottom:10}}/>
            <button onClick={copiar} style={{width:"100%",padding:"10px 0",background:copiado?"#14532d":"#10b981",border:"none",borderRadius:8,color:"#fff",cursor:"pointer",fontSize:13,fontWeight:700}}>
              {copiado?"✅ Copiado!":"📋 Copiar código"}
            </button>
          </div>
        )}

        {tab==="import"&&(
          <div>
            <div style={{fontSize:11,color:"#94a3b8",marginBottom:8}}>Cole o código de backup que você salvou antes.</div>
            <textarea value={codigo} onChange={e=>{setCodigo(e.target.value);setErro(false);setOk(false);}} placeholder="Cole o código aqui..." rows={5} style={{...inp,resize:"none",fontSize:10,marginBottom:10}}/>
            {erro&&<div style={{fontSize:11,color:"#f43f5e",marginBottom:8}}>❌ Código inválido. Verifique e tente de novo.</div>}
            {ok&&<div style={{fontSize:11,color:"#22c55e",marginBottom:8}}>✅ Dados restaurados com sucesso!</div>}
            <button onClick={restaurar} style={{width:"100%",padding:"10px 0",background:"#3b82f6",border:"none",borderRadius:8,color:"#fff",cursor:"pointer",fontSize:13,fontWeight:700}}>📥 Restaurar dados</button>
          </div>
        )}

        <button onClick={onClose} style={{width:"100%",padding:"8px 0",background:"#334155",border:"none",borderRadius:8,color:"#94a3b8",cursor:"pointer",fontSize:12,marginTop:8}}>Fechar</button>
      </div>
    </div>
  );
}

// ─── App ──────────────────────────────────────────────────────────────────────
export default function MeuAssessor() {
  const [view,setView]=useState("chat");
  const [messages,setMessages]=useState([{
    id:1,type:"bot",ts:Date.now(),
    text:"Olá! 👋 Agora você pode falar comigo sobre tudo:\n\n💸 \"Almoço 25 reais\"\n💰 \"Recebi 3 mil de freela\"\n💳 \"Devo 800 no cartão Nubank\"\n📊 \"Como foi abril?\"\n💡 \"Qual meu saldo de março?\"\n\nDigite ou use o 🎤 microfone!",
  }]);
  const [expenses,setExpenses]=useState([]);
  const [debts,setDebts]=useState([]);
  const [receitas,setReceitas]=useState([]);
  const [input,setInput]=useState("");
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [lastSaved,setLastSaved]=useState(null);
  const [storageOk,setStorageOk]=useState(null); // null=unknown, true=ok, false=fail
  const [listening,setListening]=useState(false);
  const [showBackup,setShowBackup]=useState(false);
  const expRef=useRef([]);
  const debtRef=useRef([]);
  const recRef=useRef([]);
  const [filterCat,setFilterCat]=useState("Todas");
  const [filterDebtType,setFilterDebtType]=useState("Todas");
  const [filterRecType,setFilterRecType]=useState("Todas");
  const [showDebtModal,setShowDebtModal]=useState(false);
  const [editingDebt,setEditingDebt]=useState(null);
  const [payingDebt,setPayingDebt]=useState(null);
  const [expandedDebt,setExpandedDebt]=useState(null);
  const [showRecModal,setShowRecModal]=useState(false);
  const [selMonth,setSelMonth]=useState(5);
  const bottomRef=useRef(null);
  const recogRef=useRef(null);

  useEffect(()=>{expRef.current=expenses;},[expenses]);
  useEffect(()=>{debtRef.current=debts;},[debts]);
  useEffect(()=>{recRef.current=receitas;},[receitas]);

  async function persist(exp,dbt,rec){
    setSaving(true);
    const ok=await saveAll(exp??expRef.current, dbt??debtRef.current, rec??recRef.current);
    setSaving(false);
    if(ok){setLastSaved(new Date());setStorageOk(true);}
    else setStorageOk(false);
  }

  useEffect(()=>{
    loadAll().then(d=>{
      const hasData=d.expenses?.length||d.debts?.length||d.receitas?.length;
      if(d.expenses?.length) setExpenses(d.expenses);
      if(d.debts?.length) setDebts(d.debts);
      if(d.receitas?.length) setReceitas(d.receitas);
      setLoaded(true);
      setStorageOk(!!hasData);
      if(hasData) setLastSaved(new Date());
    });
  },[]);

  useEffect(()=>{bottomRef.current?.scrollIntoView({behavior:"smooth"});},[messages,loading]);

  function toggleMic(){
    if(listening){recogRef.current?.stop();setListening(false);return;}
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){alert("Use o Chrome para reconhecimento de voz.");return;}
    try{
      const r=new SR(); r.lang="pt-BR"; r.continuous=false; r.interimResults=false;
      r.onstart=()=>setListening(true);
      r.onresult=e=>{setInput(e.results[0][0].transcript);setListening(false);};
      r.onerror=()=>setListening(false);
      r.onend=()=>setListening(false);
      recogRef.current=r; r.start();
    } catch{setListening(false);}
  }

  async function sendMessage(){
    if(!input.trim()||loading)return;
    const text=input.trim(); setInput("");
    setMessages(m=>[...m,{id:Date.now(),type:"user",text,ts:Date.now()}]);
    setLoading(true);
    try{
      const result=await parseMessage(text);
      const acoes=result.acoes||[];
      const newGastos=[], newReceitas=[], newDividas=[];
      let summaryData=null;

      for(const acao of acoes){
        if(acao.tipo==="gasto"&&acao.dados){
          const g={...acao.dados,id:Date.now()+Math.random(),ts:Date.now()};
          newGastos.push(g);
          expRef.current=[...expRef.current,g];
          setExpenses([...expRef.current]);
        } else if(acao.tipo==="receita"&&acao.dados){
          const r={id:Date.now()+Math.random(),desc:acao.dados.desc||"Receita",cat:acao.dados.cat||"Outros",valor:acao.dados.valor||0,tipo:acao.dados.tipoRec||"Realizada",mesPrev:acao.dados.tipoRec==="Prevista"?acao.dados.mesPrev:null,ts:Date.now()};
          newReceitas.push(r);
          recRef.current=[...recRef.current,r];
          setReceitas([...recRef.current]);
        } else if(acao.tipo==="divida"&&acao.dados){
          const d={id:Date.now()+Math.random(),nome:acao.dados.nome||"Dívida",tipo:acao.dados.tipoDivida||"Outros",credor:acao.dados.credor||"",total:acao.dados.total||0,vencimento:"",parcelas:null,pagamentos:[],ts:Date.now()};
          newDividas.push(d);
          debtRef.current=[...debtRef.current,d];
          setDebts([...debtRef.current]);
        } else if((acao.tipo==="resumo"||acao.tipo==="saldo")&&acao.dados){
          summaryData=computeSummary(acao.dados.periodo||"atual",expRef.current,recRef.current,debtRef.current);
        }
      }
      if(newGastos.length||newReceitas.length||newDividas.length){
        await persist(expRef.current,debtRef.current,recRef.current);
      }

      const botMsg={
        id:Date.now()+1, type:"bot",
        text:result.resposta||"Pronto! ✅",
        ts:Date.now(),
      };
      if(newGastos.length) botMsg.gastos=newGastos;
      if(newReceitas.length) botMsg.novasReceitas=newReceitas;
      if(newDividas.length) botMsg.novasDividas=newDividas;
      if(summaryData) botMsg.summary=summaryData;
      setMessages(m=>[...m,botMsg]);
    } catch{
      setMessages(m=>[...m,{id:Date.now()+1,type:"bot",text:"Erro. Tente novamente.",ts:Date.now()}]);
    }
    setLoading(false);
  }

  const delExpense=id=>{const u=expRef.current.filter(x=>x.id!==id);setExpenses(u);persist(u,null,null);};
  const addDebt=obj=>{const d={...obj,id:Date.now(),pagamentos:[],ts:Date.now()};const u=[...debtRef.current,d];setDebts(u);persist(null,u,null);};
  const updateDebt=(id,obj)=>{const u=debtRef.current.map(d=>d.id===id?{...d,...obj}:d);setDebts(u);persist(null,u,null);};
  const delDebt=id=>{const u=debtRef.current.filter(x=>x.id!==id);setDebts(u);persist(null,u,null);};
  const addPayment=(did,p)=>{const u=debtRef.current.map(d=>d.id===did?{...d,pagamentos:[...d.pagamentos,p]}:d);setDebts(u);persist(null,u,null);};
  const delPayment=(did,pid)=>{const u=debtRef.current.map(d=>d.id===did?{...d,pagamentos:d.pagamentos.filter(p=>p.id!==pid)}:d);setDebts(u);persist(null,u,null);};
  const addReceita=r=>{const u=[...recRef.current,r];setReceitas(u);persist(null,null,u);};
  const delReceita=id=>{const u=recRef.current.filter(x=>x.id!==id);setReceitas(u);persist(null,null,u);};

  function gerarBackup(){
    const dados={expenses:expRef.current,debts:debtRef.current,receitas:recRef.current,geradoEm:new Date().toISOString()};
    return "ASSESSOR_BCK:"+btoa(unescape(encodeURIComponent(JSON.stringify(dados))));
  }
  function restaurarBackup(codigo){
    try{
      const raw=codigo.trim().replace("ASSESSOR_BCK:","");
      const dados=JSON.parse(decodeURIComponent(escape(atob(raw))));
      if(!dados.expenses&&!dados.debts&&!dados.receitas) throw new Error("inválido");
      const exp=dados.expenses||[], dbt=dados.debts||[], rec=dados.receitas||[];
      setExpenses(exp); setDebts(dbt); setReceitas(rec);
      expRef.current=exp; debtRef.current=dbt; recRef.current=rec;
      persist(exp,dbt,rec);
      return true;
    } catch(e){return false;}
  }

  const totalExp=expenses.reduce((s,e)=>s+(e.valor||0),0);
  const byCat=expenses.reduce((a,e)=>({...a,[e.categoria]:(a[e.categoria]||0)+(e.valor||0)}),{});
  const cats=Object.keys(byCat).sort((a,b)=>byCat[b]-byCat[a]);
  const filtExp=filterCat==="Todas"?expenses:expenses.filter(e=>e.categoria===filterCat);
  const filtDebts=filterDebtType==="Todas"?debts:debts.filter(d=>d.tipo===filterDebtType);
  const totalDebt=debts.reduce((s,d)=>s+d.total,0);
  const totalPago=debts.reduce((s,d)=>s+d.pagamentos.reduce((x,p)=>x+p.valor,0),0);
  const debtRem=totalDebt-totalPago;
  const recRealizadas=receitas.filter(r=>r.tipo==="Realizada");
  const recPrevistas=receitas.filter(r=>r.tipo==="Prevista");
  const totalRealizado=recRealizadas.reduce((s,r)=>s+r.valor,0);
  const filtRec=filterRecType==="Todas"?receitas:receitas.filter(r=>r.tipo===filterRecType);
  const last6=getLast6();
  const monthlyData=last6.map(({year,month})=>{
    const end=monthEnd(year,month); const start=new Date(year,month,1).getTime();
    return {
      label:fmtMonthShort(year,month),
      expTotal:expenses.filter(e=>e.ts>=start&&e.ts<=end).reduce((s,e)=>s+(e.valor||0),0),
      debtPay:debts.flatMap(d=>d.pagamentos).filter(p=>p.ts>=start&&p.ts<=end).reduce((s,p)=>s+p.valor,0),
      debtRem:debts.filter(d=>d.ts<=end).reduce((sum,d)=>sum+Math.max(0,d.total-d.pagamentos.filter(p=>p.ts<=end).reduce((s,p)=>s+p.valor,0)),0),
      recReal:receitas.filter(r=>r.tipo==="Realizada"&&r.ts>=start&&r.ts<=end).reduce((s,r)=>s+r.valor,0),
    };
  });
  const nm=getNextMonth();
  const previstasNM=recPrevistas.filter(r=>r.mesPrev===nm.key).reduce((s,r)=>s+r.valor,0);
  const last2=monthlyData.slice(4);
  const avgGastos=last2.reduce((a,m)=>a+m.expTotal,0)/Math.max(last2.filter(m=>m.expTotal>0).length,1);
  const avgDebtPay=last2.reduce((a,m)=>a+m.debtPay,0)/Math.max(last2.filter(m=>m.debtPay>0).length,1);
  const debtRemNM=Math.max(0,debtRem-avgDebtPay);
  const saldoPrevisto=previstasNM-avgGastos;
  const selMonthData=monthlyData[selMonth]||monthlyData[5];

  const S={
    root:{fontFamily:"'Segoe UI',system-ui,sans-serif",background:"#0a0f1a",height:"100vh",display:"flex",flexDirection:"column",maxWidth:480,margin:"0 auto",color:"#e2e8f0",overflow:"hidden"},
    hdr:{background:"linear-gradient(135deg,#0d9964,#059669)",padding:"11px 15px",display:"flex",alignItems:"center",justifyContent:"space-between",flexShrink:0},
    tabs:{display:"flex",background:"#111827",borderBottom:"1px solid #1f2937",flexShrink:0},
    tab:a=>({flex:1,padding:"8px 0",textAlign:"center",fontSize:10,fontWeight:a?700:400,color:a?"#10b981":"#6b7280",background:"none",border:"none",borderBottom:`2px solid ${a?"#10b981":"transparent"}`,cursor:"pointer",lineHeight:1.3}),
    chatWrap:{flex:1,display:"flex",flexDirection:"column",overflow:"hidden",minHeight:0},
    chatArea:{flex:1,overflowY:"auto",padding:"11px 9px",background:"#0f172a",display:"flex",flexDirection:"column",gap:7,minHeight:0},
    msgB:{alignSelf:"flex-start",background:"#1e293b",borderRadius:"4px 13px 13px 13px",padding:"8px 12px",maxWidth:"85%",fontSize:13,lineHeight:1.5,border:"1px solid #334155"},
    msgU:{alignSelf:"flex-end",background:"linear-gradient(135deg,#065f46,#047857)",borderRadius:"13px 4px 13px 13px",padding:"8px 12px",maxWidth:"85%",fontSize:13,lineHeight:1.5},
    inpRow:{display:"flex",gap:5,padding:"8px 9px",background:"#111827",borderTop:"1px solid #1f2937",flexShrink:0,alignItems:"center"},
    inpBox:{flex:1,background:"#1e293b",border:"1px solid #334155",borderRadius:22,padding:"8px 13px",color:"#e2e8f0",fontSize:13,outline:"none"},
    micBtn:a=>({width:36,height:36,borderRadius:"50%",background:a?"#ef4444":"#1e293b",border:`1px solid ${a?"#ef4444":"#334155"}`,color:a?"#fff":"#6b7280",fontSize:15,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}),
    sendBtn:{width:36,height:36,borderRadius:"50%",background:"#10b981",border:"none",color:"#fff",fontSize:15,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0},
    sec:{flex:1,overflowY:"auto",padding:11,display:"flex",flexDirection:"column",gap:10,minHeight:0},
    card:{background:"#1e293b",border:"1px solid #334155",borderRadius:11,padding:"11px 13px"},
    sttl:{fontSize:10,color:"#6b7280",fontWeight:700,textTransform:"uppercase",letterSpacing:1,marginBottom:7},
    delBtn:{background:"#7f1d1d",border:"none",borderRadius:5,color:"#fca5a5",cursor:"pointer",padding:"3px 6px",fontSize:11,flexShrink:0},
    editBtn:{background:"#1e3a5f",border:"1px solid #3b82f6",borderRadius:5,color:"#93c5fd",cursor:"pointer",padding:"3px 6px",fontSize:11,flexShrink:0},
    fbtn:a=>({padding:"3px 8px",borderRadius:18,fontSize:10,cursor:"pointer",background:a?"#10b981":"#1e293b",color:a?"#fff":"#9ca3af",border:`1px solid ${a?"#10b981":"#374151"}`,fontWeight:a?600:400}),
    addBtn:c=>({background:c||"#10b981",border:"none",borderRadius:9,color:"#fff",padding:"9px 0",fontSize:13,fontWeight:700,cursor:"pointer",width:"100%"}),
    payBtn:{background:"#1e3a5f",border:"1px solid #3b82f6",borderRadius:6,color:"#93c5fd",padding:"3px 8px",fontSize:11,cursor:"pointer",flexShrink:0},
    ghostBtn:{background:"#1e293b",border:"1px solid #334155",borderRadius:6,color:"#94a3b8",padding:"3px 7px",fontSize:11,cursor:"pointer"},
    typing:{display:"flex",gap:4,padding:"8px 12px",background:"#1e293b",borderRadius:"4px 13px 13px 13px",alignSelf:"flex-start",width:46},
  };

  if(!loaded) return (
    <div style={{...S.root,alignItems:"center",justifyContent:"center",gap:10}}>
      <div style={{fontSize:36}}>🤖</div>
      <div style={{fontSize:13,color:"#6b7280"}}>Carregando seus dados...</div>
    </div>
  );

  return (
    <div style={S.root}>
      <style>{`
        @keyframes bounce{0%,80%,100%{transform:translateY(0)}40%{transform:translateY(-6px)}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
        ::-webkit-scrollbar{width:3px}::-webkit-scrollbar-track{background:#0f172a}::-webkit-scrollbar-thumb{background:#334155;border-radius:4px}
        *{box-sizing:border-box}input[type=number]::-webkit-inner-spin-button{-webkit-appearance:none}
        input[type=date]::-webkit-calendar-picker-indicator,input[type=month]::-webkit-calendar-picker-indicator{filter:invert(.5)}
      `}</style>

      <div style={S.hdr}>
        <div style={{display:"flex",alignItems:"center",gap:9}}>
          <div style={{width:36,height:36,borderRadius:"50%",background:"rgba(255,255,255,0.2)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:17}}>🤖</div>
          <div>
            <div style={{fontWeight:700,fontSize:13,color:"#fff"}}>Meu Assessor</div>
            <div style={{fontSize:9,color:"rgba(255,255,255,0.7)",display:"flex",alignItems:"center",gap:3}}>
              {saving
                ?<><span style={{width:5,height:5,borderRadius:"50%",background:"#fbbf24",display:"inline-block",animation:"pulse 1s infinite"}}/>Salvando...</>
                :storageOk===false
                  ?<><span style={{width:5,height:5,borderRadius:"50%",background:"#f43f5e",display:"inline-block"}}/>⚠️ Storage indisponível</>
                  :<><span style={{width:5,height:5,borderRadius:"50%",background:"#4ade80",display:"inline-block"}}/>
                    {lastSaved?"Salvo "+lastSaved.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}):"Carregado"}</>}
            </div>
          </div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <button onClick={()=>setShowBackup(true)} style={{background:"rgba(255,255,255,0.15)",border:"none",borderRadius:7,color:"#fff",fontSize:11,padding:"4px 8px",cursor:"pointer"}} title="Backup dos dados">💾</button>
          <div style={{textAlign:"right"}}>
            <div style={{fontSize:9,color:"rgba(255,255,255,0.6)"}}>Gastos · Receitas</div>
            <div style={{fontSize:12,fontWeight:700,color:"#fff"}}>{fmt(totalExp)} · <span style={{color:"#6ee7b7"}}>{fmt(totalRealizado)}</span></div>
          </div>
        </div>
      </div>

      <div style={S.tabs}>
        {[["chat","💬","Chat"],["gastos","🧾","Gastos"],["dividas","💳","Dívidas"],["receitas","💰","Receitas"],["resumo","📊","Resumo"]].map(([v,e,l])=>(
          <button key={v} style={S.tab(view===v)} onClick={()=>setView(v)}>{e}<br/>{l}</button>
        ))}
      </div>

      {/* ── CHAT ── */}
      {view==="chat"&&(
        <div style={S.chatWrap}>
          <div style={S.chatArea}>
            {messages.map(msg=>(
              <div key={msg.id} style={msg.type==="user"?S.msgU:S.msgB}>
                <div style={{whiteSpace:"pre-wrap"}}>{msg.text}</div>

                {/* Gastos card */}
                {msg.gastos?.map(g=>(
                  <div key={g.id} style={{marginTop:6,background:"rgba(16,185,129,0.1)",border:"1px solid rgba(16,185,129,0.2)",borderRadius:7,padding:"5px 9px",display:"flex",alignItems:"center",gap:7}}>
                    <span style={{fontSize:15}}>{g.emoji||CAT_ICONS[g.categoria]||"💰"}</span>
                    <div style={{flex:1}}><div style={{fontSize:12,fontWeight:600}}>{g.descricao}</div><div style={{fontSize:10,color:"#6b7280"}}>{g.categoria}</div></div>
                    <div style={{fontSize:12,fontWeight:700,color:"#10b981"}}>{fmt(g.valor)}</div>
                  </div>
                ))}

                {/* Receitas card */}
                {msg.novasReceitas?.map(r=>(
                  <div key={r.id} style={{marginTop:6,background:"rgba(34,197,94,0.1)",border:"1px solid rgba(34,197,94,0.25)",borderRadius:7,padding:"5px 9px",display:"flex",alignItems:"center",gap:7}}>
                    <span style={{fontSize:15}}>{REC_ICONS[r.cat]||"💵"}</span>
                    <div style={{flex:1}}><div style={{fontSize:12,fontWeight:600}}>{r.desc}</div><div style={{fontSize:10,color:"#6b7280"}}>{r.cat} · {r.tipo}</div></div>
                    <div style={{fontSize:12,fontWeight:700,color:"#22c55e"}}>{fmt(r.valor)}</div>
                  </div>
                ))}

                {/* Dívidas card */}
                {msg.novasDividas?.map(d=>(
                  <div key={d.id} style={{marginTop:6,background:"rgba(99,102,241,0.1)",border:"1px solid rgba(99,102,241,0.25)",borderRadius:7,padding:"5px 9px",display:"flex",alignItems:"center",gap:7}}>
                    <span style={{fontSize:15}}>{DEBT_ICONS[d.tipo]||"💳"}</span>
                    <div style={{flex:1}}><div style={{fontSize:12,fontWeight:600}}>{d.nome}</div><div style={{fontSize:10,color:"#6b7280"}}>{d.tipo}{d.credor?" · "+d.credor:""} · <span style={{color:"#f59e0b"}}>edite para mais detalhes</span></div></div>
                    <div style={{fontSize:12,fontWeight:700,color:"#a5b4fc"}}>{fmt(d.total)}</div>
                  </div>
                ))}

                {/* Summary card */}
                {msg.summary&&<SummaryCard data={msg.summary}/>}

                <div style={{fontSize:9,color:"#4b5563",marginTop:2}}>{fmtDate(msg.ts)}</div>
              </div>
            ))}
            {loading&&(
              <div style={S.typing}>
                {["0s","0.2s","0.4s"].map(d=><div key={d} style={{width:6,height:6,borderRadius:"50%",background:"#10b981",animation:"bounce 1.2s infinite",animationDelay:d}}/>)}
              </div>
            )}
            <div ref={bottomRef}/>
          </div>

          {listening&&(
            <div style={{background:"rgba(239,68,68,0.1)",borderTop:"1px solid rgba(239,68,68,0.3)",padding:"4px 11px",display:"flex",alignItems:"center",gap:5,flexShrink:0}}>
              <span style={{width:6,height:6,borderRadius:"50%",background:"#ef4444",display:"inline-block",animation:"pulse 1s infinite"}}/>
              <span style={{fontSize:11,color:"#fca5a5"}}>Ouvindo... fale agora</span>
            </div>
          )}

          <div style={S.inpRow}>
            <button style={S.micBtn(listening)} onClick={toggleMic}>🎤</button>
            <input style={S.inpBox} value={input} onChange={e=>setInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&sendMessage()} placeholder={listening?"Ouvindo...":"Gasto, receita, dívida ou resumo..."} disabled={loading}/>
            <button style={S.sendBtn} onClick={sendMessage} disabled={loading}>➤</button>
          </div>
        </div>
      )}

      {/* ── GASTOS ── */}
      {view==="gastos"&&(
        <div style={S.sec}>
          <div style={{background:"linear-gradient(135deg,#065f46,#064e3b)",border:"1px solid #10b981",borderRadius:11,padding:"13px 15px",textAlign:"center"}}>
            <div style={{fontSize:10,color:"#6ee7b7",marginBottom:2}}>TOTAL DE GASTOS</div>
            <div style={{fontSize:27,fontWeight:800,color:"#fff"}}>{fmt(totalExp)}</div>
            <div style={{fontSize:10,color:"#6ee7b7",marginTop:2}}>{expenses.length} lançamentos</div>
          </div>
          {cats.length>0&&(
            <div style={S.card}>
              <div style={S.sttl}>Por Categoria</div>
              {cats.map(cat=>{
                const val=byCat[cat],pct=totalExp>0?(val/totalExp)*100:0,clr=CAT_COLORS[cat]||"#6b7280";
                return (
                  <div key={cat} style={{display:"flex",alignItems:"center",gap:6,marginBottom:7}}>
                    <span style={{fontSize:14,width:18,textAlign:"center"}}>{CAT_ICONS[cat]||"📌"}</span>
                    <div style={{flex:1}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                        <span style={{fontSize:11,fontWeight:600}}>{cat}</span>
                        <span style={{fontSize:11,color:clr,fontWeight:700}}>{fmt(val)}</span>
                      </div>
                      <div style={{height:5,background:"#0f172a",borderRadius:4,overflow:"hidden"}}>
                        <div style={{width:`${pct}%`,height:"100%",background:clr,borderRadius:4,transition:"width .6s"}}/>
                      </div>
                    </div>
                    <span style={{fontSize:9,color:"#4b5563",width:24,textAlign:"right"}}>{pct.toFixed(0)}%</span>
                  </div>
                );
              })}
            </div>
          )}
          {expenses.length>0&&(
            <div style={S.card}>
              <div style={S.sttl}>Lançamentos — 🗑️ apagar</div>
              <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:8}}>
                {["Todas",...cats].map(c=><button key={c} style={S.fbtn(filterCat===c)} onClick={()=>setFilterCat(c)}>{c}</button>)}
              </div>
              {[...filtExp].reverse().map(e=>(
                <div key={e.id} style={{display:"flex",alignItems:"center",gap:7,background:"#0f172a",border:"1px solid #1e293b",borderRadius:8,padding:"7px 9px",marginBottom:5}}>
                  <span style={{fontSize:17}}>{e.emoji||CAT_ICONS[e.categoria]||"💰"}</span>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:11,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{e.descricao}</div>
                    <div style={{fontSize:9,color:"#4b5563"}}>{e.categoria} · {fmtDate(e.ts)}</div>
                  </div>
                  <div style={{fontSize:11,fontWeight:700,color:CAT_COLORS[e.categoria]||"#10b981",marginRight:4,flexShrink:0}}>{fmt(e.valor)}</div>
                  <button style={S.delBtn} onClick={()=>delExpense(e.id)}>🗑️</button>
                </div>
              ))}
            </div>
          )}
          {expenses.length===0&&<div style={{textAlign:"center",color:"#4b5563",padding:30}}><div style={{fontSize:38,marginBottom:7}}>💸</div><div style={{fontSize:12}}>Nenhum gasto. Registre no Chat!</div></div>}
        </div>
      )}

      {/* ── DÍVIDAS ── */}
      {view==="dividas"&&(
        <div style={S.sec}>
          {debts.length>0&&(
            <div style={{background:"linear-gradient(135deg,#1e1b4b,#1a1238)",border:"1px solid #4f46e5",borderRadius:11,padding:"11px 13px"}}>
              <div style={{fontSize:10,color:"#a5b4fc",marginBottom:6,fontWeight:700,textTransform:"uppercase",letterSpacing:1}}>Resumo Geral</div>
              <div style={{display:"flex",justifyContent:"space-between",marginBottom:6}}>
                {[{l:"Total",v:totalDebt,c:"#f1f5f9"},{l:"Já paguei",v:totalPago,c:"#22c55e"},{l:"Falta",v:debtRem,c:"#f43f5e"}].map(x=>(
                  <div key={x.l} style={{textAlign:"center"}}>
                    <div style={{fontSize:9,color:"#6b7280"}}>{x.l}</div>
                    <div style={{fontSize:13,fontWeight:800,color:x.c}}>{fmt(x.v)}</div>
                  </div>
                ))}
              </div>
              <div style={{height:5,background:"#1e293b",borderRadius:4,overflow:"hidden"}}>
                <div style={{width:`${totalDebt>0?(totalPago/totalDebt)*100:0}%`,height:"100%",background:"linear-gradient(90deg,#22c55e,#10b981)",borderRadius:4,transition:"width .6s"}}/>
              </div>
              <div style={{fontSize:9,color:"#6b7280",textAlign:"right",marginTop:2}}>{totalDebt>0?((totalPago/totalDebt)*100).toFixed(0):0}% quitado</div>
            </div>
          )}
          <button style={S.addBtn()} onClick={()=>setShowDebtModal(true)}>➕ Adicionar nova dívida</button>
          {debts.length>0&&(
            <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
              {["Todas",...DEBT_TYPES].map(t=>(
                <button key={t} style={S.fbtn(filterDebtType===t)} onClick={()=>setFilterDebtType(t)}>
                  {t!=="Todas"?DEBT_ICONS[t]+" ":""}{t}
                </button>
              ))}
            </div>
          )}
          {filtDebts.length===0&&<div style={{textAlign:"center",color:"#4b5563",padding:22}}><div style={{fontSize:36,marginBottom:7}}>💳</div><div style={{fontSize:12}}>{debts.length===0?"Nenhuma dívida. Adicione aqui ou pelo Chat!":"Sem dívidas nessa categoria."}</div></div>}
          {filtDebts.map(debt=>{
            const pago=debt.pagamentos.reduce((s,p)=>s+p.valor,0);
            const resta=debt.total-pago;
            const pct=debt.total>0?Math.min((pago/debt.total)*100,100):0;
            const quitado=resta<=0;
            const expanded=expandedDebt===debt.id;
            const dias=daysUntil(debt.vencimento);
            const vBadge=dias!=null&&!quitado?(dias<0?{bg:"#7f1d1d",c:"#fca5a5",l:`⚠️ Venceu ${Math.abs(dias)}d`}:dias<=3?{bg:"#7f1d1d",c:"#fca5a5",l:`🔴 ${dias}d`}:dias<=7?{bg:"#78350f",c:"#fcd34d",l:`🟡 ${dias}d`}:{bg:"#14532d",c:"#6ee7b7",l:`🟢 ${dias}d`}):null;
            const parc=debt.parcelas;
            const parcPagas=parc?Math.floor(pago/parc.valor):null;
            return (
              <div key={debt.id} style={{background:"#0f172a",border:`1px solid ${quitado?"#166534":"#1e293b"}`,borderRadius:10,padding:"9px 11px"}}>
                <div style={{display:"flex",alignItems:"flex-start",gap:7,marginBottom:4}}>
                  <span style={{fontSize:18}}>{quitado?"✅":DEBT_ICONS[debt.tipo]||"💳"}</span>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:3}}>
                      <div style={{fontWeight:700,fontSize:12,color:quitado?"#4ade80":"#f1f5f9",flex:1}}>{debt.nome}</div>
                      <div style={{display:"flex",gap:3,flexShrink:0,alignItems:"center"}}>
                        {vBadge&&<span style={{background:vBadge.bg,color:vBadge.c,fontSize:9,padding:"1px 5px",borderRadius:7,fontWeight:600,whiteSpace:"nowrap"}}>{vBadge.l}</span>}
                        <button onClick={()=>setEditingDebt(debt)} style={S.editBtn}>✏️</button>
                        <button onClick={()=>delDebt(debt.id)} style={S.delBtn}>🗑️</button>
                      </div>
                    </div>
                    <div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:2}}>
                      <span style={{background:"#1e293b",color:"#94a3b8",fontSize:9,padding:"1px 5px",borderRadius:7}}>{DEBT_ICONS[debt.tipo]} {debt.tipo}</span>
                      {debt.credor&&<span style={{fontSize:9,color:"#6b7280"}}>{debt.credor}</span>}
                      {parc&&<span style={{background:"rgba(59,130,246,0.15)",color:"#93c5fd",fontSize:9,padding:"1px 5px",borderRadius:7}}>📦 {parcPagas}/{parc.total}x {fmt(parc.valor)}</span>}
                    </div>
                  </div>
                </div>
                <div style={{height:5,background:"#1e293b",borderRadius:4,overflow:"hidden",margin:"4px 0"}}>
                  <div style={{width:`${pct}%`,height:"100%",background:quitado?"#22c55e":"linear-gradient(90deg,#3b82f6,#6366f1)",borderRadius:4,transition:"width .6s"}}/>
                </div>
                <div style={{display:"flex",justifyContent:"space-between",fontSize:10,marginBottom:6}}>
                  <span style={{color:"#22c55e"}}>✅ {fmt(pago)}</span>
                  <span style={{color:"#6b7280"}}>{pct.toFixed(0)}% · {fmt(debt.total)}</span>
                  <span style={{color:quitado?"#22c55e":"#f43f5e"}}>{quitado?"🎉 Quitado!":"❗ "+fmt(resta)}</span>
                </div>
                <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
                  {!quitado&&<button style={S.payBtn} onClick={()=>setPayingDebt(debt)}>💰 Registrar pgto</button>}
                  <button onClick={()=>setExpandedDebt(expanded?null:debt.id)} style={S.ghostBtn}>{expanded?"▲ Ocultar":"▼ Histórico"} ({debt.pagamentos.length})</button>
                </div>
                {expanded&&(
                  <div style={{marginTop:6,borderTop:"1px solid #1e293b",paddingTop:6}}>
                    {debt.pagamentos.length===0&&<div style={{fontSize:11,color:"#4b5563"}}>Nenhum pagamento ainda.</div>}
                    {[...debt.pagamentos].reverse().map(p=>(
                      <div key={p.id} style={{display:"flex",alignItems:"center",gap:5,marginBottom:5}}>
                        <span style={{fontSize:11}}>💚</span>
                        <div style={{flex:1}}>
                          <div style={{fontSize:11,fontWeight:600,color:"#22c55e"}}>{fmt(p.valor)}</div>
                          {p.obs&&<div style={{fontSize:10,color:"#6b7280"}}>{p.obs}</div>}
                          <div style={{fontSize:9,color:"#374151"}}>{fmtDate(p.ts)}</div>
                        </div>
                        <button onClick={()=>delPayment(debt.id,p.id)} style={{background:"none",border:"none",color:"#4b5563",cursor:"pointer",fontSize:12}}>🗑️</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── RECEITAS ── */}
      {view==="receitas"&&(
        <div style={S.sec}>
          <div style={{display:"flex",gap:7}}>
            <div style={{flex:1,background:"linear-gradient(135deg,#14532d,#15803d)",border:"1px solid #22c55e",borderRadius:11,padding:"11px 10px",textAlign:"center"}}>
              <div style={{fontSize:9,color:"#6ee7b7",marginBottom:2}}>JÁ RECEBI</div>
              <div style={{fontSize:20,fontWeight:800,color:"#fff"}}>{fmt(totalRealizado)}</div>
              <div style={{fontSize:9,color:"#6ee7b7"}}>{recRealizadas.length} entradas</div>
            </div>
            <div style={{flex:1,background:"linear-gradient(135deg,#1e3a5f,#1e40af)",border:"1px solid #3b82f6",borderRadius:11,padding:"11px 10px",textAlign:"center"}}>
              <div style={{fontSize:9,color:"#93c5fd",marginBottom:2}}>PREVISTO</div>
              <div style={{fontSize:20,fontWeight:800,color:"#fff"}}>{fmt(recPrevistas.reduce((s,r)=>s+r.valor,0))}</div>
              <div style={{fontSize:9,color:"#93c5fd"}}>{recPrevistas.length} previsões</div>
            </div>
          </div>
          <button style={S.addBtn("#22c55e")} onClick={()=>setShowRecModal(true)}>➕ Registrar receita</button>
          {receitas.length>0&&(
            <div style={{display:"flex",gap:4}}>
              {["Todas","Realizada","Prevista"].map(t=>(
                <button key={t} style={S.fbtn(filterRecType===t)} onClick={()=>setFilterRecType(t)}>
                  {t==="Realizada"?"✅ Realizadas":t==="Prevista"?"🔮 Previstas":"Todas"}
                </button>
              ))}
            </div>
          )}
          {filtRec.length===0&&<div style={{textAlign:"center",color:"#4b5563",padding:26}}><div style={{fontSize:36,marginBottom:7}}>💰</div><div style={{fontSize:12}}>Nenhuma receita. Registre aqui ou pelo Chat!</div></div>}
          {[...filtRec].reverse().map(r=>(
            <div key={r.id} style={{background:"#0f172a",border:`1px solid ${r.tipo==="Realizada"?"rgba(34,197,94,0.3)":"rgba(59,130,246,0.3)"}`,borderRadius:9,padding:"8px 10px",display:"flex",alignItems:"center",gap:8}}>
              <span style={{fontSize:18}}>{REC_ICONS[r.cat]||"💵"}</span>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:12,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{r.desc}</div>
                <div style={{display:"flex",gap:5,marginTop:1}}>
                  <span style={{fontSize:9,color:"#6b7280"}}>{r.cat}</span>
                  <span style={{fontSize:9,padding:"1px 5px",borderRadius:7,background:r.tipo==="Realizada"?"rgba(34,197,94,0.15)":"rgba(59,130,246,0.15)",color:r.tipo==="Realizada"?"#4ade80":"#93c5fd"}}>
                    {r.tipo==="Realizada"?"✅ Recebido":"🔮 "+r.mesPrev}
                  </span>
                </div>
              </div>
              <div style={{fontSize:12,fontWeight:700,color:r.tipo==="Realizada"?"#22c55e":"#3b82f6",marginRight:5,flexShrink:0}}>{fmt(r.valor)}</div>
              <button style={S.delBtn} onClick={()=>delReceita(r.id)}>🗑️</button>
            </div>
          ))}
        </div>
      )}

      {/* ── RESUMO ── */}
      {view==="resumo"&&(
        <div style={S.sec}>
          <div style={{background:"linear-gradient(135deg,#1c1917,#292524)",border:"1px solid #78716c",borderRadius:11,padding:"12px 13px"}}>
            <div style={{fontSize:10,color:"#a8a29e",fontWeight:700,textTransform:"uppercase",letterSpacing:1,marginBottom:8}}>
              🔮 Previsão — {fmtMonthShort(nm.year,nm.month)}
            </div>
            <div style={{display:"flex",justifyContent:"space-between",marginBottom:8,gap:4}}>
              {[{l:"Receitas previstas",v:previstasNM,c:"#22c55e",e:"💰"},{l:"Gastos estimados",v:avgGastos,c:"#f97316",e:"💸"},{l:"Dívida restante",v:debtRemNM,c:"#f43f5e",e:"💳"}].map(x=>(
                <div key={x.l} style={{textAlign:"center",flex:1}}>
                  <div style={{fontSize:14,marginBottom:1}}>{x.e}</div>
                  <div style={{fontSize:8,color:"#78716c",marginBottom:1}}>{x.l}</div>
                  <div style={{fontSize:12,fontWeight:800,color:x.c}}>{fmt(x.v)}</div>
                </div>
              ))}
            </div>
            <div style={{borderTop:"1px solid #292524",paddingTop:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
              <div>
                <div style={{fontSize:9,color:"#78716c"}}>Saldo previsto (receitas − gastos)</div>
                <div style={{fontSize:16,fontWeight:800,color:saldoPrevisto>=0?"#22c55e":"#f43f5e"}}>{fmt(saldoPrevisto)}</div>
              </div>
              <div style={{fontSize:22}}>{saldoPrevisto>=0?"😊":"😬"}</div>
            </div>
            {previstasNM===0&&<div style={{fontSize:10,color:"#78716c",marginTop:6,background:"rgba(120,113,108,0.1)",borderRadius:6,padding:"4px 7px"}}>💡 Diga no Chat: "Vou receber X reais em {fmtMonthShort(nm.year,nm.month)}"</div>}
          </div>

          <div style={{display:"flex",gap:4,overflowX:"auto",paddingBottom:2}}>
            {last6.map((m,i)=>(
              <button key={i} onClick={()=>setSelMonth(i)} style={{padding:"4px 9px",borderRadius:16,fontSize:10,cursor:"pointer",flexShrink:0,background:selMonth===i?"#10b981":"#1e293b",color:selMonth===i?"#fff":"#9ca3af",border:`1px solid ${selMonth===i?"#10b981":"#374151"}`,fontWeight:selMonth===i?700:400}}>
                {fmtMonthShort(m.year,m.month)}
              </button>
            ))}
          </div>

          <div style={{display:"flex",gap:6}}>
            {[{l:"Gastos",v:selMonthData.expTotal,c:"#f97316",e:"💸"},{l:"Pgtos dívida",v:selMonthData.debtPay,c:"#3b82f6",e:"💳"},{l:"Receitas",v:selMonthData.recReal,c:"#22c55e",e:"💰"},{l:"Dívida rest.",v:selMonthData.debtRem,c:"#f43f5e",e:"❗"}].map(x=>(
              <div key={x.l} style={{flex:1,background:"#1e293b",border:"1px solid #334155",borderRadius:9,padding:"8px 4px",textAlign:"center"}}>
                <div style={{fontSize:14,marginBottom:1}}>{x.e}</div>
                <div style={{fontSize:8,color:"#6b7280",marginBottom:1}}>{x.l}</div>
                <div style={{fontSize:11,fontWeight:800,color:x.c}}>{fmt(x.v)}</div>
              </div>
            ))}
          </div>

          <div style={S.card}>
            <div style={S.sttl}>💳 Dívida restante por mês</div>
            {monthlyData.every(m=>m.debtRem===0)
              ?<div style={{fontSize:11,color:"#4b5563",textAlign:"center",padding:"8px 0"}}>Sem dados de dívida ainda.</div>
              :monthlyData.map((m,i)=>{
                const maxV=Math.max(...monthlyData.map(x=>x.debtRem),1),pct=(m.debtRem/maxV)*100,sel=selMonth===i;
                return (
                  <div key={i} style={{display:"flex",alignItems:"center",gap:5,marginBottom:5,cursor:"pointer"}} onClick={()=>setSelMonth(i)}>
                    <div style={{fontSize:9,color:sel?"#f1f5f9":"#6b7280",width:38,textAlign:"right",flexShrink:0}}>{m.label}</div>
                    <div style={{flex:1,height:16,background:"#0f172a",borderRadius:4,overflow:"hidden",border:`1px solid ${sel?"#475569":"transparent"}`}}>
                      <div style={{width:`${pct}%`,height:"100%",background:sel?"linear-gradient(90deg,#f43f5e,#be185d)":"linear-gradient(90deg,#3b82f6,#6366f1)",borderRadius:4,transition:"width .6s"}}/>
                    </div>
                    <div style={{fontSize:9,color:"#f43f5e",fontWeight:700,width:58,flexShrink:0,textAlign:"right"}}>{fmt(m.debtRem)}</div>
                  </div>
                );
              })
            }
          </div>

          <div style={S.card}>
            <div style={S.sttl}>💸 Gastos por mês</div>
            {monthlyData.every(m=>m.expTotal===0)
              ?<div style={{fontSize:11,color:"#4b5563",textAlign:"center",padding:"8px 0"}}>Sem gastos ainda.</div>
              :monthlyData.map((m,i)=>{
                const maxV=Math.max(...monthlyData.map(x=>x.expTotal),1),pct=(m.expTotal/maxV)*100,sel=selMonth===i;
                return (
                  <div key={i} style={{display:"flex",alignItems:"center",gap:5,marginBottom:5,cursor:"pointer"}} onClick={()=>setSelMonth(i)}>
                    <div style={{fontSize:9,color:sel?"#f1f5f9":"#6b7280",width:38,textAlign:"right",flexShrink:0}}>{m.label}</div>
                    <div style={{flex:1,height:16,background:"#0f172a",borderRadius:4,overflow:"hidden",border:`1px solid ${sel?"#475569":"transparent"}`}}>
                      <div style={{width:`${pct}%`,height:"100%",background:sel?"linear-gradient(90deg,#f97316,#ea580c)":"linear-gradient(90deg,#22c55e,#16a34a)",borderRadius:4,transition:"width .6s"}}/>
                    </div>
                    <div style={{fontSize:9,color:"#f97316",fontWeight:700,width:58,flexShrink:0,textAlign:"right"}}>{fmt(m.expTotal)}</div>
                  </div>
                );
              })
            }
          </div>
        </div>
      )}

      {showDebtModal&&<DebtFormModal onClose={()=>setShowDebtModal(false)} onSave={addDebt}/>}
      {editingDebt&&<DebtFormModal initial={editingDebt} onClose={()=>setEditingDebt(null)} onSave={obj=>{updateDebt(editingDebt.id,obj);setEditingDebt(null);}}/>}
      {payingDebt&&<PayModal debt={payingDebt} onClose={()=>setPayingDebt(null)} onSave={addPayment}/>}
      {showRecModal&&<ReceitaModal onClose={()=>setShowRecModal(false)} onSave={addReceita}/>}
      {showBackup&&<BackupModal onClose={()=>setShowBackup(false)} gerarBackup={gerarBackup} restaurarBackup={restaurarBackup}/>}
    </div>
  );
}
