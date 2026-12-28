import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, collection, addDoc, onSnapshot, doc, updateDoc, query, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const foods = [["🍳","Rántotta"],["🥞","Palacsinta"],["🍕","Pizza"],["🍔","Hamburger"],["🥪","Szendvics"],["🍝","Tészta"],["🥓","Sült bacon"],["🍗","Rántott hús"]];
let selected = "Rántotta";
const $ = id => document.getElementById(id);
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const ordersRef = collection(db,"orders");

foods.forEach(([emoji,name])=>{
  const b=document.createElement("button"); b.className="food"+(name===selected?" selected":"");
  b.innerHTML=`<span>${emoji}</span>${name}`;
  b.onclick=()=>{selected=name;document.querySelectorAll(".food").forEach(x=>x.classList.remove("selected"));b.classList.add("selected");$("customFood").value="";};
  $("foods").append(b);
});
function tab(which){
  $("orderView").hidden=which!=="order"; $("dadView").hidden=which!=="dad";
  $("orderTab").classList.toggle("active",which==="order"); $("dadTab").classList.toggle("active",which==="dad");
}
$("orderTab").onclick=()=>tab("order"); $("dadTab").onclick=()=>tab("dad");
$("sendOrder").onclick=async()=>{
  const food=$("customFood").value.trim()||selected;
  $("sendOrder").disabled=true;
  try{
    await addDoc(ordersRef,{food,note:$("note").value.trim(),status:"pending",createdAt:serverTimestamp()});
    $("myStatus").textContent=`Elküldve apának: ${food}. Várjuk a választ!`;
    $("customFood").value=""; $("note").value="";
  }catch(e){alert("Még nincs összekötve a Firebase. Kövesd a README beállításait.");console.error(e);}
  finally{$("sendOrder").disabled=false;}
};
onSnapshot(query(ordersRef,orderBy("createdAt","desc")),snap=>{
  $("ordersList").innerHTML="";
  snap.forEach(s=>{
    const o=s.data(), card=document.createElement("article");card.className="order";
    const title=document.createElement("strong");title.textContent="🍽️ "+o.food;card.append(title);
    if(o.note){const p=document.createElement("p");p.textContent=o.note;card.append(p);}
    const status=document.createElement("p");status.className="muted";status.textContent=({pending:"⏳ Válaszra vár",accepted:"✅ Apa elfogadta",rejected:"❌ Elutasítva",ready:"🎉 Elkészült"})[o.status]||o.status;card.append(status);
    if(o.status==="pending"){
      const row=document.createElement("div");row.className="actions";
      row.append(action("✅ Elfogadom","accept",()=>change(s.id,"accepted")),action("❌ Elutasítom","reject",()=>change(s.id,"rejected")));card.append(row);
    } else if(o.status==="accepted"){card.append(action("☑️ Elkészült!","done",()=>change(s.id,"ready")));}
    $("ordersList").append(card);
  });
});
function action(label,cls,fn){const b=document.createElement("button");b.textContent=label;b.className=cls;b.onclick=fn;return b;}
async function change(id,status){await updateDoc(doc(db,"orders",id),{status});}
if("serviceWorker" in navigator) navigator.serviceWorker.register("./service-worker.js").catch(console.error);