/* Чек-листы: превращает символ ☐ в отмечаемый флажок. Отметки хранятся в браузере студента (localStorage) и общие для RU/UZ/EN. */
(function(){
  var L={ru:['Повторено','из'],uz:['Takrorlandi','dan'],kk:['Қайталанды','ішінен'],en:['Reviewed','of']};
  var css='.chk{display:inline-flex;gap:.55em;align-items:flex-start;cursor:pointer}.chk input{margin:.3em 0 0;width:1.05em;height:1.05em;flex:none;cursor:pointer;accent-color:var(--accent,#1f6feb)}.chk input:checked+span{opacity:.6;text-decoration:line-through}li.chk-li{list-style:none;margin-left:-1.2em}.chk-count{margin:0 0 14px;font-size:.92em;opacity:.8}.chk-count b{font-variant-numeric:tabular-nums}@media print{.chk-count{display:none}}';
  var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
  var base='chk:'+location.pathname.replace(/index\.html$/,'')+':';
  function get(k){try{return localStorage.getItem(k)==='1'}catch(e){return false}}
  function set(k,v){try{v?localStorage.setItem(k,'1'):localStorage.removeItem(k)}catch(e){}}
  var panes=document.querySelectorAll('section.pane[data-doc]'),all={};
  function mk(el,key,txt){
    var lab=document.createElement('label');lab.className='chk';
    var cb=document.createElement('input');cb.type='checkbox';cb.dataset.k=key;cb.checked=get(key);
    var sp=document.createElement('span');sp.textContent=txt;
    lab.appendChild(cb);lab.appendChild(sp);return lab;
  }
  function refresh(){
    panes.forEach(function(p){
      var c=p.querySelector('.chk-count b');if(!c)return;
      var n=p.querySelectorAll('input[data-k]'),d=0;n.forEach(function(i){if(i.checked)d++});
      c.textContent=d+' / '+n.length;
    });
  }
  panes.forEach(function(p){
    var doc=p.dataset.doc,lang=p.dataset.lang||'ru',i=0;
    var items=p.querySelectorAll('li,td');
    items.forEach(function(el){
      var t=el.textContent.replace(/^\s+|\s+$/g,'');
      if(t.charAt(0)!=='☐')return;
      var key=base+doc+':'+(i++);
      var f=el.firstChild;
      if(f&&f.nodeType===3)f.nodeValue=f.nodeValue.replace(/^\s*\u2610\s*/,'');
      var lab=mk(el,key,'');var sp=lab.querySelector('span');
      while(el.firstChild)sp.appendChild(el.firstChild);
      el.appendChild(lab);
      if(el.tagName==='LI')el.classList.add('chk-li');
    });
    if(i){
      var art=p.querySelector('.prose')||p,w=L[lang]||L.ru;
      var d=document.createElement('p');d.className='chk-count';d.innerHTML=w[0]+': <b></b>';
      art.insertBefore(d,art.firstChild);
    }
  });
  refresh();
  document.addEventListener('change',function(e){
    var cb=e.target;if(!cb||!cb.dataset||!cb.dataset.k)return;
    set(cb.dataset.k,cb.checked);
    document.querySelectorAll('input[data-k="'+cb.dataset.k+'"]').forEach(function(o){o.checked=cb.checked});
    refresh();
  });

  /* Сворачиваемый блок «С чего начать» с сохранением состояния по странице. */
  var starts=document.querySelectorAll('section.start');
  if(starts.length){
    var sk='start-hide:'+location.pathname.replace(/index\.html$/,'');
    var SL={ru:['Свернуть','Показать шаги'],uz:['Yig‘ish','Qadamlarni ko‘rsatish'],kk:['Жасыру','Қадамдарды көрсету'],en:['Hide','Show steps']};
    var sc=document.createElement('style');
    sc.textContent='.start-hd{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px}.start-hd h2{margin:0}.start.is-collapsed .start-hd{margin:0}.start.is-collapsed ol,.start.is-collapsed .note{display:none}.start-tog{font:500 13px var(--sans,system-ui,sans-serif);padding:5px 11px;border:1px solid var(--rule);border-radius:6px;background:var(--bg);color:var(--muted);cursor:pointer;white-space:nowrap}.start-tog:hover{color:var(--accent);border-color:var(--accent)}';
    document.head.appendChild(sc);
    var collapsed=get(sk);
    function applyStart(){
      starts.forEach(function(s){
        s.classList.toggle('is-collapsed',collapsed);
        var b=s.querySelector('.start-tog');if(!b)return;
        var w=SL[s.dataset.l]||SL.ru;
        b.textContent=collapsed?w[1]:w[0];
        b.setAttribute('aria-expanded',String(!collapsed));
      });
    }
    starts.forEach(function(s){
      var h=s.querySelector('h2');if(!h)return;
      var hd=document.createElement('div');hd.className='start-hd';
      var b=document.createElement('button');b.type='button';b.className='start-tog';
      b.addEventListener('click',function(){collapsed=!collapsed;set(sk,collapsed);applyStart();});
      h.parentNode.insertBefore(hd,h);hd.appendChild(h);hd.appendChild(b);
    });
    applyStart();
  }
})();
