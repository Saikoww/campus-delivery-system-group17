(function () {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"
  })[c]);
  const places = {
    A:["学苑驿站",.12,.53], B:["教学路口",.45,.26], C:["图书馆",.48,.76],
    D:["启明公寓",.86,.50], E:["第一食堂",.19,.82], F:["信息楼",.67,.19]
  };
  const edges = [["A","B",3],["B","D",4],["A","C",4],["C","D",5],["E","C",2],["B","F",2],["F","C",3]];
  const categories = {"parcel":"普通快件","food":"餐品","document":"学习资料","forbidden":"禁运物品（测试）"};
  const stages = {
    pending:["待调度","warm"],assigned:["已接单",""],transit:["配送中",""],
    handover:["待签收","warm"],delivered:["已签收","done"],cancelled:["已取消","neutral"]
  };
  const navMap = {
    student:[["publish","发布配送"],["orders","我的订单"],["track","履约详情"]],
    rider:[["market","接单台"],["task","配送任务"],["route","路线导航"]],
    admin:[["supervise","订单监管"],["cases","异常处理"],["policy","校园规则"],["riders","骑手资质"]],
    ops:[["overview","运营看板"],["ledger","结算对账"]]
  };
  const stepOrder = ["pending","assigned","transit","handover","delivered"];
  const roleTitles = {student:"下单方",rider:"配送方",admin:"平台管理员",ops:"系统运营方"};
  const navIcons = {publish:"＋",orders:"≡",track:"◉",market:"↗",task:"▤",route:"⌁",
    supervise:"▤",cases:"!",policy:"≡",riders:"✓",overview:"▥",ledger:"▤"};
  const storageKey = "campus-course-prototype-v1";
  const page = $("#page");
  const clock = () => new Date().toLocaleTimeString("zh-CN", {hour:"2-digit",minute:"2-digit"});
  const place = (id) => places[id]?.[0] ?? "校外示例点";
  const money = (cents) => "¥" + (cents / 100).toFixed(2);
  const makeOrder = (id, pickup, drop, category, phase, fee) => ({
    id,pickup,drop,category,phase,fee,weight:1,window:45,note:"",rider:"",
    code:String(480000 + id),events:[{time:"11:42",label:"订单已发布"}],caseId:null,rated:false
  });
  const seed = () => {
    const pending = makeOrder(2401,"E","D","food","pending",500);
    const transit = makeOrder(2402,"A","D","parcel","transit",500);
    const delivered = makeOrder(2403,"F","C","document","delivered",500);
    transit.rider = delivered.rider = "林同学";
    transit.events.push({time:"11:45",label:"骑手林同学已接单"},{time:"11:51",label:"在学苑驿站确认取件"});
    delivered.events.push({time:"11:46",label:"骑手林同学已接单"},{time:"12:08",label:"现场核验完成"});
    return {nextId:2404,orders:[pending,transit,delivered],cases:[],entries:[{orderId:2403,fee:500,reviewed:false}],
      maxKg:5,closed:[],policyVersion:1,riderApproved:false};
  };
  function load() {
    try {
      const cached = JSON.parse(localStorage.getItem(storageKey));
      if (cached && Array.isArray(cached.orders) && Array.isArray(cached.closed)) return cached;
    } catch {}
    return seed();
  }
  let data = load();
  let role = "student";
  let currentPage = "publish";
  let activeId = data.orders.find(o=>o.phase === "transit")?.id ?? data.orders[0]?.id;
  let filter = "all";
  let toastTimer;
  const get = (id = activeId) => data.orders.find(o => o.id === Number(id));
  const save = () => { try { localStorage.setItem(storageKey, JSON.stringify(data)); } catch {} };
  const idText = (id) => "CD-" + id;
  const label = (phase) => stages[phase][0];
  const badge = (text, tone = "") => `<span class="pill ${tone}">${esc(text)}</span>`;
  const status = (o) => o.caseId ? badge("异常处理中","fail") : badge(...stages[o.phase]);
  const action = (name, text, id = "", tone = "") =>
    `<button type="button" class="${tone}" data-action="${name}" data-id="${id}">${text}</button>`;
  const link = (route, text) => `<a class="btn secondary" href="#${route}">${text}</a>`;
  const card = (heading, content, kind = "") => `<section class="card ${kind}"><h2>${heading}</h2>${content}</section>`;
  const row = (lead, sub, end) => `<div class="row"><div><strong>${lead}</strong><small>${sub}</small></div><div class="row-actions">${end}</div></div>`;
  const details = (pairs) => pairs.map(([name,value])=>`<div class="detail-line"><span class="muted">${name}</span><strong>${value}</strong></div>`).join("");
  const field = (id, name, control, wide = false) => {
    const appearance = {pickup:" stop-field",drop:" stop-field destination"}[id] ?? "";
    return `<div class="field${wide ? " full" : ""}${appearance}"><label for="${id}">${name}</label>${control}</div>`;
  };
  const select = (id, opts, val) => `<select id="${id}" name="${id}">${opts.map(([k,t])=>`<option value="${esc(k)}"${k === val ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  const input = (id, props = "") => `<input id="${id}" name="${id}" ${props}>`;
  const heading = (title, sub) => `<div class="page-head"><div><h1 tabindex="-1">${title}</h1><p>${sub}</p></div></div>`;
  const metrics = (pairs) => `<div class="metrics">${pairs.map(([val,t])=>`<div class="metric"><strong>${val}</strong><span>${t}</span></div>`).join("")}</div>`;
  const orderLine = (o, btn) => row(idText(o.id) + " · " + categories[o.category],
    place(o.pickup) + " → " + place(o.drop), status(o) + btn);
  const list = (rows, empty) => `<div class="rows">${rows.length ? rows.join("") : `<p class="muted">${empty}</p>`}</div>`;
  function toast(text) {
    const node = $("#toast");
    node.textContent = text;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, 4200);
  }
  function move(route, focus = true) {
    const changed = currentPage !== route;
    currentPage = route;
    if (location.hash !== "#" + route) history.replaceState(null, "", "#" + route);
    render(focus);
    if (changed) window.scrollTo(0, 0);
  }
  function addEvent(order, labelText) {
    order.events.push({time:clock(),label:labelText});
  }
  function phase(order, next, event) {
    order.phase = next;
    addEvent(order,event);
  }
  function formError(form, text, fieldId) {
    const element = $(".error",form);
    element.textContent = text;
    element.hidden = false;
    if (fieldId) {
      const control = $("#" + fieldId,form);
      control?.setAttribute("aria-invalid","true");
      control?.focus();
    }
  }
  function form(name, fields, buttonText) {
    return `<form id="${name}" novalidate><div class="form-grid">${fields}</div><p class="error" role="alert" hidden></p><div class="buttons"><button type="submit">${buttonText}</button></div></form>`;
  }
  function publish() {
    const locations = [...Object.entries(places).map(([id, value])=>[id,value[0]]),["X","校外示例点"]];
    const preview = card("校园路线预览",
      '<canvas class="map" id="map" role="img" aria-label="校园路线预览"></canvas>'+
      '<div class="map-legend"><span><i></i>通行路线</span><span><i class="blocked"></i>封闭路段</span></div>'+
      '<div class="map-footer" id="preview-summary" aria-live="polite"></div>',"map-card");
    return heading("发布配送","选择校园内的取送点，即可查看预计路线和配送费用。") +
      `<div class="grid publish-grid">${card("填写配送订单",form("publish-form",
        field("pickup","取件点",select("pickup",locations,"A")) +
        field("drop","送达点",select("drop",locations,"D")) +
        field("category","物品类型",select("category",Object.entries(categories),"parcel")) +
        field("weight","物品重量（kg）",input("weight",'type="number" min="0.1" step="0.1" value="1"')) +
        field("window","最迟送达",select("window",[["30","30 分钟内"],["45","45 分钟内"],["60","60 分钟内"]],"45")) +
        field("note","交接备注",input("note",'maxlength="80" placeholder="例如在一楼值班处交接"')) +
        '<div class="checkout field full"><div><span class="field-name">预计费用</span><br><small>演示订单金额</small></div><output id="quote">¥5.00</output></div>',
        "提交配送订单"),"publish-form")}
      <div class="stack">${preview}${card("配送规则",
        details([["服务范围","校内启用的交接点"],["重量上限",data.maxKg + " kg"],["规则版本","V" + data.policyVersion]]) +
        link("orders","查看我的订单"),"soft")}</div></div>`;
  }
  function orderList(admin = false) {
    const items = data.orders.filter(o => filter === "all" || (filter === "case" ? o.caseId : o.phase === filter));
    const options = [["all","全部状态"],...Object.entries(stages).map(([k,a])=>[k,a[0]]),["case","异常处理中"]];
    return heading(admin ? "订单监管" : "我的订单",admin ? "按状态筛选，核对当前处理阶段和审计事件。" : "查看订单、交接进度与待处理事项。") +
      card("订单列表",`<div class="toolbar"><label for="filter">订单状态</label>${select("filter",options,filter)}</div><p></p>` +
        list([...items].reverse().map(o=>orderLine(o,action(admin?"inspect":"open","查看",o.id,"secondary"))),"暂无符合筛选条件的订单。"));
  }
  function timeline(order) {
    return `<ol class="timeline">${order.events.map(e=>`<li><time>${esc(e.time)}</time><span>${esc(e.label)}</span></li>`).join("")}</ol>`;
  }
  function progressStepper(order) {
    const index = stepOrder.indexOf(order.phase);
    if (index < 0) return "";
    return '<ol class="stepper" aria-label="配送进度">' + stepOrder.map((code,i) =>
      `<li class="${i===index?"current":i<index?"complete":""}" ${i===index?'aria-current="step"':""}><i aria-hidden="true"></i><span>${label(code)}</span></li>`
    ).join("") + '</ol>';
  }
  function track() {
    const o = get();
    if (!o) return heading("履约详情","从我的订单中选择一条记录。") + card("暂无订单",link("orders","打开我的订单"));
    const cancel = o.phase === "pending" ? action("cancel","取消订单",o.id,"danger") : "";
    const code = o.phase === "handover" ?
      `<p class="muted">当面向骑手出示演示收货码</p><p id="handoff-code" class="pin">${o.code}</p>` : "";
    const rating = o.phase === "delivered" && !o.rated ? form("rating-form",
      field("score","配送评价",select("score",[["5","5 分 · 满意"],["4","4 分"],["3","3 分"],["2","2 分"],["1","1 分"]],"5"),true),
      "提交评价") : o.rated ? "<p class='hint'>已完成评价。</p>" : "";
    const chat = ["assigned","transit","handover"].includes(o.phase) ? form("chat-form",
      field("message","订单留言",input("message",'maxlength="80" placeholder="填写交接信息"'),true),"发送留言") : "";
    return heading("履约详情",`${idText(o.id)} · ${categories[o.category]}`) +
      `<div class="grid">${card("进度与记录",status(o)+progressStepper(o)+timeline(o)+`<div class="buttons">${link("orders","返回订单")}${cancel}</div>`)}
      ${card("交接信息",details([["取件",place(o.pickup)],["送达",place(o.drop)],["费用",money(o.fee)],["骑手",o.rider || "待分配"]]) +
        (o.note ? `<p class="hint">备注 ${esc(o.note)}</p>`:"") + code + rating + chat)}</div>`;
  }
  function market() {
    const pending = data.orders.filter(o => o.phase === "pending" && !o.caseId);
    const active = data.orders.filter(o => ["assigned","transit","handover"].includes(o.phase) && o.rider === "林同学");
    return heading("接单台","示例骑手林同学可从待调度订单池领取任务。") +
      metrics([[pending.length,"待调度"],[active.length,"我的在途"],[Math.max(0,3-active.length),"剩余容量"],["在线","班次状态"]]) +
      `<div class="grid">${card("待调度订单",list([...pending].reverse().map(o=>orderLine(o,action("accept","接单",o.id))),"目前没有可接订单。"))}
      ${card("我的当前任务",list([...active].reverse().map(o=>orderLine(o,action("task","继续配送",o.id,"secondary"))),"暂时没有在途任务。"))}</div>`;
  }
  function task() {
    const o = get();
    if (!o || o.rider !== "林同学") return heading("配送任务","请先在接单台选择或接收任务。") + card("当前没有任务",link("market","打开接单台"));
    const buttons = {
      assigned:action("pickup","确认取件",o.id),
      transit:action("arrive","确认到达",o.id),
      handover:form("verify-form",field("code","收货码",input("code",'inputmode="numeric" maxlength="6" autocomplete="off" placeholder="输入 6 位收货码"'),true),"核验并签收"),
      delivered:`<p class="hint">已完成签收，运营台账已更新。</p>`
    };
    const exceptionForm = !o.caseId && ["assigned","transit","handover"].includes(o.phase) ? card("上报异常",
      form("case-form",field("reason","异常类型",select("reason",[["收货人不在","收货人不在"],["道路不可通行","道路不可通行"],["物品状态异常","物品状态异常"]],"收货人不在"),true) +
        field("explanation","补充情况",input("explanation",'maxlength="80" placeholder="说明已知情况"'),true),"提交异常"),"soft") : "";
    return heading("配送任务",`${idText(o.id)} · ${place(o.pickup)} → ${place(o.drop)}`) +
      `<div class="grid">${card("当前履约",status(o)+details([["取件点",place(o.pickup)],["送达点",place(o.drop)],["下单重量",o.weight+" kg"]])+
        (o.caseId ? `<p class="notice problem">管理员处置前请保留货物和交接证据。</p>` : `<div>${buttons[o.phase] ?? ""}</div>`) +
        `<div class="buttons">${link("route","路线导航")}${link("market","返回接单台")}</div>`)}
        <div class="stack">${exceptionForm}${card("事件时间线",timeline(o))}</div></div>`;
  }
  const edgeKey = (a,b) => [a,b].sort().join("-");
  function shortest(start,end) {
    const remaining = new Set(Object.keys(places)), distances = {[start]:0}, parent = {};
    while (remaining.size) {
      const current = [...remaining].sort((a,b)=>(distances[a]??Infinity)-(distances[b]??Infinity))[0];
      if (distances[current] === undefined) break;
      remaining.delete(current);
      if (current === end) {
        const route = [end];
        while (parent[route[0]]) route.unshift(parent[route[0]]);
        return {route,minutes:distances[end]};
      }
      for (const [a,b,w] of edges) {
        const next = current === a ? b : current === b ? a : "";
        if (!remaining.has(next) || data.closed.includes(edgeKey(a,b))) continue;
        const candidate = distances[current] + w;
        if (candidate < (distances[next]??Infinity)) {
          distances[next] = candidate;
          parent[next] = current;
        }
      }
    }
    return null;
  }
  function routePage() {
    const o = get();
    const result = shortest(o?.pickup ?? "A",o?.drop ?? "D");
    const routeLabel = result?.route.map(place).join(" → ") ?? "目的地不可达";
    return heading("路线导航","查看当前任务的沿途交接点，演示封路后的路线更新。") +
      `<div class="grid">${card("校园路线",`<canvas class="map" id="map" role="img" aria-label="${esc(routeLabel)}"></canvas><div class="map-legend"><span><i></i>通行路线</span><span><i class="blocked"></i>封闭路段</span></div><div class="map-footer"><strong>${routeLabel}</strong>${result?badge("预计 "+result.minutes+" 分钟"):badge("暂不可达","fail")}</div>`,"map-card")}
      ${card("封路演练",`<p class="hint">切换道路的通行状态，路线和耗时会同步更新。</p><div class="stack route-switches">
        ${action("closure",data.closed.includes("B-D")?"开放教学路口到公寓":"封闭教学路口到公寓","B-D","secondary")}
        ${action("closure",data.closed.includes("C-D")?"开放图书馆到公寓":"封闭图书馆到公寓","C-D","secondary")}</div>` +
        (result ? "" : '<p class="notice problem">请保留当前任务，在配送任务里上报道路不可通行。</p>') +
        `<div class="buttons">${link("task","返回配送任务")}</div>`,"soft")}</div>`;
  }
  function drawMap() {
    const canvas = $("#map");
    if (!canvas) return;
    const formPreview = currentPage === "publish";
    const order = get();
    const pickup = formPreview ? $("#pickup").value : order?.pickup ?? "A";
    const dropoff = formPreview ? $("#drop").value : order?.drop ?? "D";
    const result = pickup !== dropoff && places[pickup] && places[dropoff] ? shortest(pickup,dropoff) : null;
    if (formPreview) {
      const description = result ? result.route.map(place).join(" → ") :
        pickup === dropoff ? "请选择不同的取送点" :
        !places[pickup] || !places[dropoff] ? "校外点超出配送范围" : "暂无可通行路线";
      $("#preview-summary").innerHTML = "<strong>"+description+"</strong>"+
        (result ? badge("预计 "+result.minutes+" 分钟") : badge("路线不可用","warm"));
      canvas.setAttribute("aria-label",description);
    }
    const w=canvas.clientWidth, h=canvas.clientHeight, scale=Math.min(devicePixelRatio || 1,2);
    if (!w || !h) return;
    canvas.width=w*scale; canvas.height=h*scale;
    const ctx=canvas.getContext("2d");
    ctx.scale(scale,scale);
    ctx.fillStyle="#e8eedf"; ctx.fillRect(0,0,w,h);
    const campusAreas = [
      [.04,.10,.31,.25,"#dce7d1"],[.40,.04,.29,.16,"#dce5d2"],[.78,.11,.27,.24,"#d5e4cd"],
      [.33,.46,.28,.15,"#e0e9d6"],[.73,.66,.30,.27,"#dbe8d4"],[.04,.65,.29,.26,"#dce7d3"]
    ];
    for (const [x,y,bw,bh,color] of campusAreas) {
      ctx.fillStyle=color; ctx.beginPath(); ctx.roundRect(x*w,y*h,bw*w,bh*h,11); ctx.fill();
    }
    for (const [x,y,size] of [[.1,.17,12],[.22,.25,18],[.26,.17,8],[.86,.18,16],[.93,.23,15],[.57,.52,22],[.48,.49,11],[.87,.79,20],[.92,.83,11],[.11,.72,16],[.23,.73,9]]) {
      ctx.fillStyle="#b4caae70"; ctx.beginPath(); ctx.arc(x*w,y*h,size*.62,0,2*Math.PI); ctx.fill();
    }
    ctx.fillStyle="#e9dcc6";
    for (const [x,y,bw,bh] of [[.56,.08,.08,.033],[.64,.13,.09,.04],[.48,.14,.07,.03],[.86,.29,.085,.047],[.80,.33,.065,.04],[.09,.91,.11,.037],[.52,.85,.11,.04]]) {
      ctx.beginPath(); ctx.roundRect(x*w,y*h,bw*w,bh*h,4); ctx.fill();
    }
    const ids=result?.route ?? [];
    const routeEdges=ids.slice(1).map((id,i)=>edgeKey(ids[i],id));
    function road(a,b,color,lineWidth,dash=[]) {
      const [,ax,ay]=places[a], [,bx,by]=places[b];
      ctx.beginPath(); ctx.moveTo(w*ax,h*ay); ctx.lineTo(w*bx,h*by);
      ctx.strokeStyle=color; ctx.lineWidth=lineWidth; ctx.lineCap="round";
      ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
    }
    for(const [a,b] of edges) road(a,b,"#fffdf8",10);
    for(const [a,b,cost] of edges){
      const [,ax,ay]=places[a], [,bx,by]=places[b];
      const key=edgeKey(a,b), closed=data.closed.includes(key), selected=routeEdges.includes(key);
      if (selected) road(a,b,"#228563",5.5);
      if (closed) road(a,b,"#b25247",3,[5,4]);
      if (!selected && !closed) road(a,b,"#b1bfb4",1.35);
      const x=w*(ax+bx)/2, y=h*(ay+by)/2-10;
      ctx.font="11px Microsoft YaHei, sans-serif"; ctx.textAlign="center";
      const mark = closed ? "封闭" : String(cost);
      const width = ctx.measureText(mark).width+10;
      ctx.fillStyle="#fffdf8"; ctx.beginPath(); ctx.roundRect(x-width/2,y-10,width,15,5); ctx.fill();
      ctx.fillStyle=closed?"#a53435":"#38634f";ctx.fillText(mark,x,y+1);
    }
    for(const [id,[name,x,y]] of Object.entries(places)){
      const endpoint = [pickup,dropoff].includes(id) && result;
      ctx.beginPath(); ctx.arc(w*x,h*y,endpoint?7:ids.includes(id)?5:4,0,2*Math.PI);
      ctx.fillStyle=endpoint?"#13634e":ids.includes(id)?"#478973":"#729080"; ctx.fill();
      ctx.lineWidth=2; ctx.strokeStyle="#fff"; ctx.stroke();
      ctx.font="bold 11.5px Microsoft YaHei, sans-serif"; ctx.textAlign="center";
      const tw=ctx.measureText(name).width+13;
      const cx=Math.min(w-tw/2-5,Math.max(tw/2+5,w*x));
      const cy=h*y+(["E","C"].includes(id)?24:-16);
      ctx.fillStyle="#fffffff0";ctx.beginPath();ctx.roundRect(cx-tw/2,cy-12,tw,18,6);ctx.fill();
      ctx.fillStyle=endpoint?"#174b38":"#3f5d4e";ctx.fillText(name,cx,cy+1);
    }
  }
  function cases() {
    const items=[...data.cases].reverse();
    return heading("异常处理","查看上报原因、交接阶段与恢复操作。") +
      card("异常单",list(items.map(item => row(`${idText(item.orderId)} · ${esc(item.reason)}`,
        esc(item.note || "未填写补充情况") + (item.resolution ? " · " + esc(item.resolution) : ""),
        item.open ? badge("待处理","fail")+action("case-open","处置",item.id) : badge("已处理","done"))),"当前暂无异常。可切换配送方上报。"))+
      `<div id="case-context"></div>`;
  }
  function policy() {
    return heading("校园规则","查看当前生效规则和校园交接点。") +
      `<div class="grid">${card("物品与限重",`${details([["版本","V"+data.policyVersion],["当前限重",data.maxKg+" kg"],["禁运","演示禁运类别始终拒绝"]])}` +
        form("policy-form",field("maxkg","发布新限重（kg）",input("maxkg",`type="number" min="1" max="20" step="1" value="${data.maxKg}"`),true),
          "发布示例版本"))}${card("校内服务点",list(Object.values(places).map(([t])=>row(t,"已启用的校园点位",badge("校内","done"))),"暂无交接点。"))}</div>`;
  }
  function riders() {
    return heading("骑手资质","查看示例学生的骑手申请与审核状态。") +
      card("骑手申请",row("周同学","学生身份核验通过 · 示例材料齐备",data.riderApproved ?
        badge("已审核通过","done") : badge("待审核","warm")+action("approve","通过审核")));
  }
  function overview() {
    const total=data.orders.length, delivered=data.orders.filter(o=>o.phase==="delivered").length;
    const pending=data.orders.filter(o=>o.phase==="pending").length, caseCount=new Set(data.cases.map(c=>c.orderId)).size;
    const percent=(n)=>Math.round(n/Math.max(1,total)*100)+"%";
    return heading("运营看板","按当前示例订单统计。签收率与异常率以已受理订单量为分母。")+
      metrics([[total,"受理订单"],[pending,"待调度"],[percent(delivered),"签收率"],[percent(caseCount),"异常率"]])+
      `<div class="grid">${card("履约状态分布",Object.entries(stages).map(([key,[name]])=>{
        const count=data.orders.filter(o=>o.phase===key).length;
        return `<div class="bar-row"><span>${name}</span><div class="track"><span style="width:${percent(count)}"></span></div><strong>${count}</strong></div>`;
      }).join(""))}${card("结算概况",details([["应付分录",data.entries.length],["待核对",data.entries.filter(e=>!e.reviewed).length]])+link("ledger","打开结算对账"),"soft")}</div>`;
  }
  function ledger() {
    const total=data.entries.reduce((acc,item)=>acc+item.fee,0);
    return heading("结算对账","签收后生成一次示例应付分录。金额用人民币展示。")+
      metrics([[data.entries.length,"已入账订单"],[money(total),"应付合计"],[data.entries.filter(e=>!e.reviewed).length,"待核对"]])+
      card("应付明细",list([...data.entries].reverse().map(e=>row(idText(e.orderId),money(e.fee)+" · 由签收事件触发",
        e.reviewed?badge("已核对","done"):action("review","标记已核对",e.orderId,"secondary"))),"暂无分录。")+
        `<div class="buttons">${action("export","导出示例 CSV")}</div>`);
  }
  const views={publish,orders:()=>orderList(),track,market,task,route:routePage,supervise:()=>orderList(true),cases,policy,riders,overview,ledger};
  function render(focus=false) {
    $("#nav").innerHTML=navMap[role].map(([key,title])=>`<a href="#${key}" ${currentPage===key?'aria-current="page"':""}><span class="nav-icon" aria-hidden="true">${navIcons[key]}</span><span>${title}</span></a>`).join("");
    $("#role-select").value=role;
    $("#scope").textContent=roleTitles[role];
    $("#nav-role").textContent=roleTitles[role];
    $("#current-title").textContent=navMap[role].find(([key])=>key===currentPage)?.[1] ?? "";
    page.innerHTML=views[currentPage]();
    if(currentPage==="route" || currentPage==="publish") drawMap();
    if(focus) $("h1",page)?.focus({preventScroll:true});
  }
  function validRoute(route) {
    const pair = Object.entries(navMap).find(([,items])=>items.some(([key])=>key===route));
    if (!pair) return;
    role=pair[0];filter="all";move(route);
  }
  function accept(order) {
    if (!order || order.phase !== "pending" || order.caseId) return toast("订单状态已变化，请刷新列表。");
    const used=data.orders.filter(o=>o.rider==="林同学"&&["assigned","transit","handover"].includes(o.phase)).length;
    if (used>=3) return toast("已达到演示运力上限。");
    order.rider="林同学";phase(order,"assigned","骑手林同学已接单");activeId=order.id;
    save();move("task");toast("已接单，可前往取件。");
  }
  function finishAction(order,next,expected,info) {
    if (!order || order.phase !== expected || order.caseId) return toast("当前状态无法进行此操作。");
    phase(order,next,info);save();render();toast(info);
  }
  function openCase(caseId) {
    const item=data.cases.find(c=>c.id===caseId && c.open);
    if(!item) return;
    $("#case-context").innerHTML=card("登记处置",`<p>${idText(item.orderId)} · ${esc(item.reason)}</p>`+
      form("resolve-form",field("resolution","处置依据",input("resolution",'maxlength="80" placeholder="例如已联系收货人"'),true)+
        `<input type="hidden" name="caseId" value="${item.id}">`,"恢复配送"));
    $("#resolution").focus();
  }
  function csv() {
    const body=data.entries.map(e=>[idText(e.orderId),(e.fee/100).toFixed(2),e.reviewed?"已核对":"待核对"].join(","));
    const url=URL.createObjectURL(new Blob(["\ufeff订单编号,金额（元）,状态\r\n"+body.join("\r\n")],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="示例配送对账.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  $("#role-select").addEventListener("change", (event)=>{role=event.target.value;filter="all";move(navMap[role][0][0]);});
  $("#reset").addEventListener("click",()=>{data=seed();activeId=2402;role="student";filter="all";save();move("publish");toast("已恢复示例数据。");});
  window.addEventListener("hashchange",()=>validRoute(location.hash.slice(1)));
  window.addEventListener("resize",drawMap);
  page.addEventListener("input",(event)=>{
    if(event.target.id==="weight" && $("#quote")) $("#quote").textContent=money(500+Math.ceil(Math.max(0,Number(event.target.value)-1)*150));
  });
  page.addEventListener("change",(event)=>{
    if(event.target.id==="filter"){filter=event.target.value;render();$("#filter").focus();}
    if(["pickup","drop"].includes(event.target.id)) drawMap();
  });
  page.addEventListener("click",(event)=>{
    const el=event.target.closest("[data-action]");
    if(!el) return;
    const key=el.dataset.action, id=Number(el.dataset.id), o=get(id);
    if(key==="open" || key==="task"){activeId=id;move(key==="open"?"track":"task");}
    if(key==="inspect") {
      const old=$("#admin-inspection");old?.remove();
      const target=document.createElement("div");target.className="stack";target.id="admin-inspection";
      target.innerHTML=card(idText(o.id)+" · 审计记录",timeline(o)+`<div class="buttons">${link("cases","处理异常")}</div>`);
      page.append(target);target.scrollIntoView({block:"nearest"});
    }
    if(key==="cancel") finishAction(o,"cancelled","pending","下单人已取消订单");
    if(key==="accept") accept(o);
    if(key==="pickup") finishAction(o,"transit","assigned","已确认取件");
    if(key==="arrive") finishAction(o,"handover","transit","骑手已到达，等待现场签收");
    if(key==="case-open") openCase(id);
    if(key==="closure"){
      const edge=el.dataset.id;
      data.closed=data.closed.includes(edge)?data.closed.filter(x=>x!==edge):[...data.closed,edge];
      save();render();toast("道路状态已更新，路线已重算。");
    }
    if(key==="approve"){data.riderApproved=true;save();render();toast("示例资质已审核。");}
    if(key==="review"){const entry=data.entries.find(x=>x.orderId===id);if(entry)entry.reviewed=true;save();render();toast("已标记核对。");}
    if(key==="export") csv();
  });
  page.addEventListener("submit",(event)=>{
    event.preventDefault();
    const f=event.target, values=new FormData(f), o=get();
    $("[role=alert]",f).hidden=true;
    f.querySelectorAll("[aria-invalid]").forEach(input=>input.removeAttribute("aria-invalid"));
    const value=(fieldName)=>String(values.get(fieldName)??"").trim();
    if(f.id==="publish-form"){
      const [pickup,drop,category]=["pickup","drop","category"].map(value), weight=Number(value("weight"));
      if(!places[pickup]||!places[drop]) return formError(f,"校外点不在配送范围内，请选择校内点位。",!places[pickup]?"pickup":"drop");
      if(pickup===drop) return formError(f,"取件点与送达点应不同。","drop");
      if(category==="forbidden") return formError(f,"该类别属于演示禁运物品。","category");
      if(!Number.isFinite(weight)||weight<=0||weight>data.maxKg) return formError(f,`重量须大于 0 且不超过 ${data.maxKg} kg。`,"weight");
      const newOrder=makeOrder(data.nextId++,pickup,drop,category,"pending",500+Math.ceil(Math.max(0,weight-1)*150));
      newOrder.weight=weight;newOrder.window=Number(value("window"));newOrder.note=value("note");newOrder.events[0].time=clock();
      data.orders.push(newOrder);activeId=newOrder.id;save();move("track");toast("订单已创建，等待校内调度。");
    }
    if(f.id==="verify-form"){
      if(o.caseId || o.phase!=="handover") return formError(f,"当前无法签收。","code");
      if(value("code")!==o.code) return formError(f,"收货码不匹配。订单仍为待签收。","code");
      phase(o,"delivered","收货码核验通过，订单已签收");
      if(!data.entries.some(x=>x.orderId===o.id)) data.entries.push({orderId:o.id,fee:o.fee,reviewed:false});
      save();render();toast("签收成功，已生成一笔应付记录。");
    }
    if(f.id==="chat-form"){
      if(!value("message")) return formError(f,"请输入留言内容。","message");
      addEvent(o,"下单人留言："+value("message"));save();render();toast("已添加订单留言。");
    }
    if(f.id==="rating-form"){
      o.rated=true;addEvent(o,"下单人已评价 "+value("score")+" 分");save();render();toast("评价已提交。");
    }
    if(f.id==="case-form"){
      if(!value("explanation")) return formError(f,"请补充现场情况。","explanation");
      const id=data.cases.length+1;
      data.cases.push({id,orderId:o.id,reason:value("reason"),note:value("explanation"),open:true});
      o.caseId=id;addEvent(o,"配送方上报 "+value("reason"));save();render();toast("异常已上报，等待管理员处置。");
    }
    if(f.id==="resolve-form"){
      if(!value("resolution")) return formError(f,"请填写恢复配送的依据。","resolution");
      const item=data.cases.find(x=>x.id===Number(value("caseId")));
      item.open=false;item.resolution=value("resolution");
      const order=get(item.orderId);order.caseId=null;addEvent(order,"管理员恢复配送 · "+item.resolution);
      save();render();toast("已恢复原履约阶段。");
    }
    if(f.id==="policy-form"){
      const max=Number(value("maxkg"));
      if(!Number.isInteger(max)||max<1||max>20) return formError(f,"请输入 1 到 20 的整数。","maxkg");
      data.maxKg=max;data.policyVersion++;save();render();toast("示例规则 V"+data.policyVersion+" 已生效。");
    }
  });
  validRoute(location.hash.slice(1));
  if (!$("#nav").childElementCount) render();
})();
