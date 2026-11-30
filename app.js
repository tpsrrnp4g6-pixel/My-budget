const STORAGE_KEY = "my-budget-v1";
const $ = (id) => document.getElementById(id);
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const money = (n) => `${Number(n || 0).toLocaleString("ru-RU",{maximumFractionDigits:2})} ₽`;
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

let state = loadState();
let editingPeriod = false;
function loadState(){
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.periods) && Array.isArray(saved.expenses)) return saved;
  } catch {}
  return {periods:[], expenses:[], activePeriodId:null};
}
function save(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function activePeriod(){ return state.periods.find(p=>p.id===state.activePeriodId && !p.closed) || null; }
function periodExpenses(p){ return p ? state.expenses.filter(e=>e.periodId===p.id) : []; }
function datePlus(date, days){
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate()+days);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function dateDiff(from, to){
  return Math.round((new Date(`${to}T12:00:00`)-new Date(`${from}T12:00:00`))/86400000);
}
function daysRemaining(p){
  if(!p) return 0;
  const end = datePlus(p.startDate, p.totalDays);
  const now = new Date(`${todayISO()}T12:00:00`);
  const finish = new Date(`${end}T12:00:00`);
  return Math.max(0, Math.ceil((finish-now)/86400000));
}
function toast(message){
  $("toast").textContent=message;
  $("toast").classList.add("show");
  setTimeout(()=>$("toast").classList.remove("show"),2200);
}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function render(){
  const p=activePeriod();
  const ex=periodExpenses(p);
  const spent=ex.reduce((s,e)=>s+e.amount,0);
  const left=(p?.budget||0)-spent;
  const days=daysRemaining(p);
  const today=todayISO();
  const todayEx=state.expenses.filter(e=>e.date===today);
  const todaySpent=todayEx.reduce((s,e)=>s+e.amount,0);
  const daily=days>0?left/days:0;

  $("remainingAmount").textContent=money(left);
  $("dailyAvailable").textContent=money(daily);
  $("daysLeft").textContent=String(days);
  $("spentTotal").textContent=money(spent);
  $("initialBudget").textContent=money(p?.budget||0);
  $("periodLabel").textContent=p?`Старт ${p.startDate}`:"Нет активного периода";
  const percent=p?.budget>0?Math.min(100,spent/p.budget*100):0;
  $("budgetProgress").style.width=`${percent}%`;
  $("progressCaption").textContent=p?`Использовано ${percent.toFixed(0)}% бюджета`:"Создай зарплатный период, чтобы начать";
  $("todaySpent").textContent=money(todaySpent);
  $("statsRemaining").textContent=money(left);
  $("averageSpent").textContent=money(ex.length?spent/Math.max(1,Math.min(p.totalDays, p.totalDays-days)):0);

  const cats={};
  ex.forEach(e=>cats[e.category]=(cats[e.category]||0)+e.amount);
  const sorted=Object.entries(cats).sort((a,b)=>b[1]-a[1]);
  $("topCategory").textContent=sorted[0]?.[0]||"—";
  $("categoryStats").innerHTML=sorted.length?sorted.map(([name,value])=>`
    <div class="category-row"><div class="category-label"><span>${esc(name)}</span><strong>${money(value)}</strong></div>
    <div class="bar"><span style="width:${spent?value/spent*100:0}%"></span></div></div>`).join(""):"Пока нет данных для статистики.";

  const renderExpenses=(items)=>items.length?items.sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt).map(e=>`
    <div class="expense-item">
      <div class="expense-icon">${categoryIcon(e.category)}</div>
      <div class="expense-info"><strong>${esc(e.category)}</strong><small>${esc(e.date)}${e.note?` · ${esc(e.note)}`:""}</small></div>
      <div class="expense-value">−${money(e.amount)}</div>
      <button class="delete-button" data-delete="${e.id}" aria-label="Удалить расход">×</button>
    </div>`).join(""):'<div class="empty-state">Расходов пока нет.</div>';
  $("todayList").innerHTML=renderExpenses(todayEx);
  const filter=$("historyFilter").value;
  const history=state.expenses.filter(e=>filter==="current"?(p&&e.periodId===p.id):true);
  $("historyList").innerHTML=renderExpenses(history);

  $("periodHistory").innerHTML=state.periods.filter(x=>x.closed).length?
    state.periods.filter(x=>x.closed).slice().reverse().map(x=>{
      const xs=periodExpenses(x), total=xs.reduce((s,e)=>s+e.amount,0);
      return `<div class="period-row"><div><strong>${esc(x.startDate)} · ${esc(x.endDate||"Закрыт")}</strong><small>${xs.length} операций · бюджет ${money(x.budget)}</small></div><strong>${money(x.budget-total)} осталось</strong></div>`;
    }).join(""):"Закрытых периодов пока нет.";
  document.querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>deleteExpense(b.dataset.delete)));
}
function categoryIcon(c){return ({ "Продукты":"🛒","Транспорт":"🚕","Кафе и рестораны":"☕","Дом":"🏠","Покупки":"🛍️","Развлечения":"🎟️","Здоровье":"💊","Связь":"📱","Другое":"📌"})[c]||"📌";}
function deleteExpense(id){
  if(!confirm("Удалить этот расход?"))return;
  state.expenses=state.expenses.filter(e=>e.id!==id);save();render();toast("Расход удалён");
}
function openNewPeriod(){
  const p=activePeriod();
  if(p){
    if(!confirm("Начать новый период? Текущий будет закрыт, а его история сохранится."))return;
    p.closed=true;p.endDate=todayISO();
  }
  editingPeriod=false;
  $("periodDialogTitle").textContent="Новый зарплатный период";
  $("periodDialogHint").textContent="Укажи сумму, которой располагаешь до следующей зарплаты, и число календарных дней, включая сегодняшний.";
  $("periodSubmit").textContent="Начать новый период";
  $("periodBudget").value="";
  $("periodDays").value="14";
  $("periodStart").value=todayISO();
  $("periodDialog").showModal();
}
function openSetPeriod(){
  const p=activePeriod();
  if(!p){openNewPeriod();return;}
  editingPeriod=true;
  $("periodDialogTitle").textContent="Изменить текущий период";
  $("periodDialogHint").textContent="Измени бюджет и оставшиеся дни. Все ранее внесённые расходы сохранятся в истории и останутся привязаны к этому периоду.";
  $("periodSubmit").textContent="Сохранить изменения";
  $("periodBudget").value=p.budget;
  $("periodDays").value=Math.max(1,daysRemaining(p));
  $("periodStart").value=p.startDate;
  $("periodDialog").showModal();
}
$("periodForm").addEventListener("submit",e=>{
  e.preventDefault();
  const budget=Number($("periodBudget").value), days=Number($("periodDays").value), startDate=$("periodStart").value;
  if(!(budget>0&&days>0&&days<=366&&startDate)){toast("Проверь параметры периода");return;}
  if(editingPeriod){
    const p=activePeriod();
    if(!p){editingPeriod=false;toast("Активный период не найден");return;}
    const elapsed=Math.max(0,dateDiff(p.startDate,todayISO()));
    p.budget=budget;
    p.totalDays=Math.min(366,elapsed+days);
    save();$("periodDialog").close();render();toast("Период обновлён, расходы сохранены");
    editingPeriod=false;
    return;
  }
  const p={id:uid(),budget,totalDays:days,startDate,closed:false,createdAt:Date.now()};
  state.periods.push(p);state.activePeriodId=p.id;save();$("periodDialog").close();render();toast("Новый период начат");
});
$("expenseForm").addEventListener("submit",e=>{
  e.preventDefault();
  const p=activePeriod();
  if(!p){toast("Сначала создай зарплатный период");openNewPeriod();return;}
  const amount=Number($("expenseAmount").value), date=$("expenseDate").value;
  if(!(amount>0)||!date){toast("Укажи корректную сумму и дату");return;}
  if(date<p.startDate){toast("Дата расхода раньше начала периода");return;}
  state.expenses.push({id:uid(),periodId:p.id,amount,category:$("expenseCategory").value,date,note:$("expenseNote").value.trim(),createdAt:Date.now()});
  save();$("expenseAmount").value="";$("expenseNote").value="";render();toast("Расход записан");
});
$("historyFilter").addEventListener("change",render);
$("newPeriodTop").addEventListener("click",openNewPeriod);
$("setPeriodButton").addEventListener("click",openSetPeriod);
$("settingsToggle").addEventListener("click",()=>$("settingsDialog").showModal());
$("exportData").addEventListener("click",()=>{
  const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download=`my-budget-backup-${todayISO()}.json`;a.click();URL.revokeObjectURL(url);
});
$("importButton").addEventListener("click",()=>$("importFile").click());
$("importFile").addEventListener("change",async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    const parsed=JSON.parse(await file.text());
    if(!Array.isArray(parsed.periods)||!Array.isArray(parsed.expenses))throw Error();
    state=parsed;save();render();$("settingsDialog").close();toast("Резервная копия загружена");
  }catch{toast("Не удалось прочитать файл резервной копии");}
  e.target.value="";
});
$("resetData").addEventListener("click",()=>{
  if(!confirm("Точно удалить все периоды и расходы? Сначала экспортируй резервную копию, если она нужна."))return;
  state={periods:[],expenses:[],activePeriodId:null};save();render();$("settingsDialog").close();toast("Данные удалены");
});
$("expenseDate").value=todayISO();
render();
if(!activePeriod()) setTimeout(()=>{if(!activePeriod())openNewPeriod();},350);
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
