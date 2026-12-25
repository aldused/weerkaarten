/* Shared Weerlab navigation and product routing. */
(() => {
  'use strict';
  const paths = {
    home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    cloud:'<path d="M7 18a5 5 0 1 1 1-9.9A6.5 6.5 0 0 1 20.5 11 3.5 3.5 0 0 1 20 18Z"/>',
    history:'<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7m2-4v5l3 2"/>',
    star:'<path d="m12 3 2.8 5.7 6.3.9-4.55 4.4 1.1 6.2L12 17.3l-5.65 2.9 1.1-6.2L2.9 9.6l6.3-.9Z"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
    arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
    chevron:'<path d="m9 5 7 7-7 7"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    warning:'<path d="m12 3 10 18H2Z"/><path d="M12 9v5m0 3v.01"/>',
    globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    tools:'<path d="M14.5 6.5a5 5 0 0 0-6.4 6.4L3 18a2.1 2.1 0 0 0 3 3l5.1-5.1a5 5 0 0 0 6.4-6.4L14 13l-3-3Z"/>',
    grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    list:'<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>',
    filter:'<path d="M3 6h5m4 0h9M3 18h11m4 0h3"/><circle cx="10" cy="6" r="2"/><circle cx="16" cy="18" r="2"/>',
    radar:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 6-6"/><circle cx="12" cy="12" r="1"/>',
    chart:'<path d="M3 3v18h18M6 15l4-6 4 4 6-8"/>',
    map:'<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Zm6-3v15m6-12v15"/>',
    text:'<path d="M6 3h9l4 4v14H6Z"/><path d="M14 3v5h5M9 12h7m-7 4h5"/>',
    water:'<path d="M12 3s-7 8-7 12a7 7 0 0 0 14 0c0-4-7-12-7-12Z"/>',
    lightning:'<path d="m13 2-9 12h7l-1 8 10-13h-8Z"/>',
    thermometer:'<path d="M9 14.8V5a3 3 0 0 1 6 0v9.8a5 5 0 1 1-6 0ZM12 10v7"/>',
    wind:'<path d="M3 8h12a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h5a3 3 0 1 1-3 3"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
    menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
    pulse:'<path d="M2 12h4l3-8 5 16 3-8h5"/>',
  };
  const icon = (name, cls='') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths[name] || paths.map}</svg>`;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const $ = selector => document.querySelector(selector);
  const site = window.WEERLAB_MENU_SITE || {};
  const personal=window.MijnWeerlab;
  let lastPersonalProduct='';
  function trackPersonalProduct(){
    if(!personal?.loaded()){lastPersonalProduct='';return;}
    const id=state.product?.id||'';if(id===lastPersonalProduct)return;lastPersonalProduct=id;if(id)personal.visit(id);
  }
  const selfPage = site.selfPage || 'index.html';
  const overviewHash = site.startOpVierluik ? '#menu/overzicht' : '#menu/start';
  const mosMenu=window.WeerlabMosMenu;
  const temperatureTabs=mosMenu?.bekendeTabs || new Set(['grondtemp','tn','tx','mist','wind','mos']);
  const movedTemperatureTabs = {"rijnmond":"temperatuur-rijnmond.html","neerslag":"neerslag-rijnmond.html"};
  function temperatureRoute(tab) {
    return temperatureTabs.has(tab)
      ? 'speciale-mos-mix?tab=' + tab
      : 'speciale-mos-mix';
  }
  const storagePrefix = site.storagePrefix || 'weerlab-menu-v9';
  const products = MENU_PRODUCTS;
  const byId = new Map(products.map(p => [p.id, p]));
  const categories = site.categories || {
    start:{name:'Overzicht',icon:'home'},
    nu:{name:'Nu',icon:'sun',title:'Het weer van dit moment',description:'Bekijk buien, satellietbeelden en de laatste metingen.',types:[['nu','Alles'],['beeld','Radar & satelliet'],['metingen','Metingen'],['water','Water & kust']]},
    verwachting:{name:'Verwachting',icon:'cloud',title:'Wat gaat het weer doen?',description:'Van de komende bui tot de verwachting voor volgende week.',types:[['kaarten','Weerkaarten'],['pluim','Pluimen & kansen'],['tekst','Weerbericht']]},
    terugkijken:{name:'Terugkijken',icon:'history',title:'Het weer in perspectief',description:'Bekijk eerdere metingen, weerrecords en klimaatgemiddelden.',types:[['alles','Alles'],['terug','Metingen & archief'],['klimaat','Records & klimaat']]},
    favorieten:{name:personal||!site.storagePrefix?'Mijn Weerlab':'Favorieten',icon:'star',title:personal||!site.storagePrefix?'Mijn Weerlab':'Jouw favorieten',description:'Alles wat je graag bij de hand houdt, op één plek.'},
    professioneel:{name:'Voor professionals',icon:'tools',title:'Voor professionals',description:'Verdieping, analyse en gereedschap voor de weerstudio.',types:[['vak','Alles'],['analyse','Analyse'],['tv','TV & uitzending'],['studio','Studio']]},
  };
  const typeNames=site.typeNames || {nu:'Nu',kaarten:'Weerkaarten',pluim:'Pluimen & kansen',tekst:'Weerbericht',terug:'Maand & archief',klimaat:'Records & klimaat',vak:'Voor professionals',nieuws:'Nieuws'};
  const filterSets=site.filterSets || {
    kaarten:[['veld','Weerelement'],['model','Model / bron'],['gebied','Gebied']],
    pluim:[['bron','Type verwachting'],['grootheid','Weerelement'],['vorm','Weergave']],
  };
  const productIcon = p => ({warning:'warning',radar:'radar',neerslag:'water',temp:'thermometer',wind:'wind',bewolking:'cloud',sat:'cloud',bliksem:'lightning',vierluik:'grid',pluim:'chart',pluim6:'chart',pluimtrend:'chart',meteogram:'chart',tekst:'text',wereld:'globe',studio:'tools',water:'water',records:'chart',tabel:'list',skewt:'chart',kansen:'chart'})[p.icon] || 'map';
  function readStorage(key,fallback){try{return JSON.parse(localStorage.getItem(key)) ?? fallback;}catch{return fallback;}}
  const previous=[];
  const defaultFavorites=site.defaultFavorites || (site.storagePrefix?['radar','significant','pluim-ens6']:[]);
  const migrated=Array.isArray(previous)?previous.map(id=>products.find(p=>p.href==='index.html#'+id)?.id).filter(Boolean):[];
  let saved=site.storagePrefix?readStorage(storagePrefix+'-favorites',migrated.length?migrated:defaultFavorites):[];
  let favorites=Array.isArray(saved)?[...new Set(saved.map(id=>['global4','hires4'].includes(id)?'weerkaart':id).filter(id=>byId.has(id)))]:defaultFavorites;
  if(personal)favorites=[];
  let view=readStorage(storagePrefix+'-view','cards')==='list'?'list':'cards';
  let state={}, filterOpen=false, toastTimer, searchTimer, searchOrigin='#start';
  const main=$('#main'), search=$('#search'), dialog=$('#menu-dialog');
  function readSavedPages(){
    const stored=readStorage(storagePrefix+'-saved-pages',[]);
    if(!Array.isArray(stored))return [];
    return stored.filter(p=>{try{const u=new URL(p.url);return u.origin===location.origin&&/^https?:$/.test(u.protocol)&&typeof p.title==='string';}catch{return false;}});
  }
  let savedPages=personal||!site.storagePrefix?[]:readSavedPages(),restoringPageView=false;
  const pageActions=document.createElement('nav');pageActions.id='page-actions';pageActions.className='page-actions';pageActions.setAttribute('aria-label','Deze pagina');
  pageActions.append($('#product-permalink'));
  pageActions.querySelector('#product-permalink').target='_blank';pageActions.querySelector('#product-permalink').rel='noopener';
  if(personal)pageActions.insertAdjacentHTML('afterbegin','<a id="page-personal-back" class="mw-back" href="#menu/favorieten" hidden>← Mijn Weerlab</a>');
  pageActions.insertAdjacentHTML('beforeend',`<button type="button" id="page-copy">Kopieer URL</button><button type="button" id="page-save" aria-pressed="false">☆ Bewaar deze pagina</button><details class="bookmark-help"><summary>Bladwijzer</summary><p>Bewaar deze pagina in je browser met <kbd>${/Mac|iPhone|iPad/.test(navigator.platform)?'⌘D':'Ctrl+D'}</kbd>. Op je telefoon: open het browsermenu en kies ‘Bladwijzer toevoegen’ of ‘Favorieten’.</p></details><input id="page-url" type="url" readonly hidden aria-label="Directe URL van deze pagina">`);
  // Terug, titel en beeldvullend staan in dezelfde regel: dat scheelt een hele kopregel boven de kaart.
  pageActions.prepend($('#product-back'),$('#product-title'));
  pageActions.querySelector('.bookmark-help').after($('#product-expand'));
  const mobileActions=document.createElement('div');mobileActions.className='page-tools';
  mobileActions.innerHTML='<button type="button" id="page-tools-toggle" aria-expanded="false" aria-controls="page-tools-list">Pagina-opties</button>';
  const list=document.createElement('div');list.id='page-tools-list';
  for(const node of ['#product-permalink','#page-copy','#page-save','.bookmark-help'])list.append(pageActions.querySelector(node));
  mobileActions.append(list);pageActions.insertBefore(mobileActions,pageActions.querySelector('#product-expand'));
  function closePageTools(focus=false){
    const button=$('#page-tools-toggle');button.setAttribute('aria-expanded','false');
    list.querySelector('.bookmark-help').open=false;
    if(focus)button.focus();
  }
  mobileActions.querySelector('#page-tools-toggle').addEventListener('click',event=>{
    const button=event.currentTarget;if(button.getAttribute('aria-expanded')==='true')closePageTools();
    else button.setAttribute('aria-expanded','true');
  });
  document.addEventListener('pointerdown',event=>{if(!mobileActions.contains(event.target)&&event.target.id!=='page-url')closePageTools();});
  mobileActions.addEventListener('keydown',event=>{if(event.key==='Escape'&&$('#page-tools-toggle').getAttribute('aria-expanded')==='true'){event.stopPropagation();closePageTools(true);}});
  document.querySelector('.product-heading').remove();
  main.before(pageActions);
  function favoriteCount(){return favorites.length+savedPages.length;}
  function currentPageLink(){
    const url=new URL(selfPage,location.href);url.hash=location.hash || (site.preferDefaultOnEntry && state.productRoute ? '#'+state.productRoute : '#menu/start');
    let title=document.title.replace(/ · Weerlab$/,'');
    if(state.product?.id==='beta'){
      try{
        const doc=$('#product-frame').contentDocument,tab=doc?.querySelector('.tab.actief'),child=doc?.querySelector('.tab-panel.actief iframe');
        if(tab){
          const params=new URLSearchParams();params.set('tab',tab.dataset.tab);title='BETA · '+tab.textContent.trim();
          if(child){const view=new URL(child.contentWindow.location.href);view.searchParams.delete('v');if(view.origin===location.origin&&(view.search||view.hash))params.set('view',view.pathname+view.search+view.hash);}
          url.hash='beta?'+params;
        }
      }catch{}
    }
    if(state.product?.id==='kansenpluim'){const place=new URLSearchParams(state.productRoute.split('?')[1]).get('plaats');if(place)title+=' · '+place;}
    if(state.product?.id==='speciale-mos-mix'){
      // De keuze (kaart of MOS & controle) staat in de pagina zelf; de adresbalk volgt de hash van het frame.
      let tab=new URLSearchParams(state.productRoute.split('?')[1]).get('tab');
      try{
        const frameURL=new URL($('#product-frame').contentWindow.location.href);
        if(frameURL.origin===url.origin&&/\/beta_temperaturen(?:\.html)?$/.test(frameURL.pathname))tab=frameURL.hash.slice(1);
      }catch{}
      url.hash = temperatureRoute(tab);
      if(mosMenu)title=mosMenu.titelVoor(tab);
    }
    if(state.productRoute&&!['beta','speciale-mos-mix'].includes(state.product?.id)&&window.WeerlabPageLinks){
      const frame=$('#product-frame'), snapshot=WeerlabPageLinks.capture(frame);
      if(snapshot){url.hash=WeerlabPageLinks.inject(url.hash,snapshot);title=WeerlabPageLinks.title(snapshot)||title;}
    }
    const basic=!!state.product&&url.hash===new URL(state.product.href,location.href).hash;
    return {url:url.href,title,basic,id:state.product?.id};
  }
  function refreshPageActions(){
    if(restoringPageView)return;
    // Een nagekomen update van het oude frame mag een nieuwe link niet terugzetten.
    if(state.product?.id==='speciale-mos-mix' && location.hash.slice(1)!==state.productRoute)return;
    const page=currentPageLink();
    if(window.WeerlabTabIdentity?.isMosRoute(state.product?.id||state.productRoute))window.WeerlabTabIdentity.applyMos();
    else if(state.product?.id==='weerbriefing'||state.productRoute==='weerbriefing')window.WeerlabTabIdentity?.applyBriefing();
    else if(state.product?.id==='pluim-ens6'||state.productRoute==='pluim-ens6')window.WeerlabTabIdentity?.applyPlume();
    if(personal)$('#page-personal-back').hidden=!state.productRoute;
    if(['beta','speciale-mos-mix'].includes(state.product?.id)&&location.hash!==new URL(page.url).hash){
      history.replaceState(null,'',new URL(page.url).hash);$('#product-frame').dataset.route=location.hash.slice(1);state=readRoute();
    }
    if(page.id==='speciale-mos-mix' && mosMenu){
      const frame=$('#product-frame');
      if($('#product-title').textContent!==page.title)$('#product-title').textContent=page.title;
      if(frame.title!==page.title)frame.title=page.title;
      if(document.title!==page.title+' · Weerlab')document.title=page.title+' · Weerlab';
    }
    $('#product-permalink').href=page.url;$('#product-permalink').title=page.url;
    $('#page-copy').title='Kopieer de directe link naar '+page.title;
    const marked=savedPages.some(p=>p.url===page.url)||(page.basic&&favorites.includes(page.id));
    $('#page-save').setAttribute('aria-pressed',String(marked));$('#page-save').textContent=marked?'★ Pagina bewaard':'☆ Bewaar deze pagina';
    $('#page-save').disabled=!!personal&&!personal.ready();
    $('#page-save').title=(marked?'Verwijder uit':'Bewaar in')+(personal?' Mijn Weerlab':' Favorieten binnen Weerlab');
    $('#page-url').value=page.url;$('#page-url').hidden=true;
  }
  async function copyPageLink(){
    const page=currentPageLink(),input=$('#page-url');let copied=false;
    try{await navigator.clipboard.writeText(page.url);copied=true;}catch{
      input.value=page.url;input.hidden=false;input.focus();input.select();try{copied=document.execCommand('copy');}catch{}
      if(copied){input.hidden=true;$('#page-copy').focus();}
    }
    say(copied?'Directe link naar '+page.title+' gekopieerd.':'Kopieer de geselecteerde link met Ctrl+C of ⌘C.',true);
  }
  function saveCurrentPage(){
    const page=currentPageLink();
    if(personal){if(!personal.ready())return;if(page.basic&&byId.has(page.id))personal.toggle(page.id);else personal.togglePage(page);return;}
    if(page.basic&&byId.has(page.id)){toggleFavorite(page.id);refreshPageActions();return;}
    const removing=savedPages.some(p=>p.url===page.url);
    savedPages=removing?savedPages.filter(p=>p.url!==page.url):[{url:page.url,title:page.title},...savedPages];
    const stored=save(storagePrefix+'-saved-pages',savedPages);renderNav();prefixMenuLinks();refreshPageActions();
    if(!state.productRoute&&state.page==='favorieten')render();
    say((removing?'Pagina verwijderd uit':'Pagina bewaard bij')+' Favorieten'+(stored?'.':'; alleen voor deze sessie.'),true);
  }
  function savedPagesSection(){
    return savedPages.length?`<section class="saved-pages"><h2>Bewaarde pagina’s</h2><ul>${savedPages.map(p=>`<li><a href="${escape(p.url)}">${icon('star')}<span>${escape(p.title)}</span>${icon('arrow')}</a><button type="button" data-remove-page="${escape(p.url)}" aria-label="${escape(p.title)} verwijderen uit bewaarde pagina’s">${icon('close')}</button></li>`).join('')}</ul></section>`:'';
  }
  const linkedDocuments=new WeakSet();
  function wirePageActions(frame){
    let doc;try{doc=frame.contentDocument;}catch{return;}if(!doc||linkedDocuments.has(doc))return;linkedDocuments.add(doc);
    const update=()=>setTimeout(refreshPageActions,0);
    for(const event of ['click','change','input'])doc.addEventListener(event,update,true);
    doc.defaultView.addEventListener('hashchange',update);
    doc.addEventListener('load',event=>{if(event.target.tagName==='IFRAME'){wirePageActions(event.target);update();}},true);
    doc.querySelectorAll('iframe').forEach(wirePageActions);
  }
  function restoreSavedState(frame,route){
    if(!window.WeerlabPageLinks)return;
    const snapshot=WeerlabPageLinks.decode(new URLSearchParams(route.split('?')[1]||'').get('wlstate'));
    if(!snapshot)return;
    restoringPageView=true;let attempts=0;
    const tick=()=>{
      if(!frame.isConnected||frame.dataset.route!==route){restoringPageView=false;return;}
      let restored=false;try{restored=WeerlabPageLinks.restore(frame,snapshot);}catch{}
      if(restored||++attempts>=80){restoringPageView=false;refreshPageActions();return;}
      setTimeout(tick,150);
    };
    tick();
  }
  function restoreBetaView(frame){
    if(state.product?.id!=='beta')return;
    const view=new URLSearchParams(state.productRoute.split('?')[1]||'').get('view');if(!view)return;
    try{
      const child=frame.contentDocument?.querySelector('.tab-panel.actief iframe');if(!child)return;
      const wanted=new URL(view,location.href),configured=new URL(child.src,frame.src);
      const clean=u=>u.pathname.replace(/\/index(?:\.html)?$/,'/').replace(/\.html$/,'').replace(/\/$/,'');
      const graphPair=new Set(['/windplaat','/neerslagplaat','/temperatuurplaat','/weergrafieken-extra']);
      const sameGraphs=graphPair.has(clean(wanted))&&graphPair.has(clean(configured));
      if(wanted.origin!==location.origin||(!sameGraphs&&clean(wanted)!==clean(configured)))return;
      if(sameGraphs)configured.pathname=clean(wanted)+'.html';
      for(const [key,value]of wanted.searchParams)if(key!=='v')configured.searchParams.set(key,value);configured.hash=wanted.hash;
      const current=new URL(child.src,frame.src);
      if(clean(current)===clean(configured)&&current.search===configured.search&&current.hash===configured.hash)return;
      restoringPageView=true;
      child.addEventListener('load',()=>{restoringPageView=false;wirePageActions(child);refreshPageActions();},{once:true});
      child.src=configured.href;
    }catch{restoringPageView=false;}
  }

  function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
  function say(message,toast=false){$('#announcement').textContent=message;if(toast){clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').classList.add('visible');toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),2500);}}
  function routeUrl(page,type,filters={}){const q=new URLSearchParams();if(type)q.set('type',type);Object.entries(filters).forEach(([key,value])=>{if(value)q.set(key,value);});return '#menu/'+page+(q.size?'?'+q:'');}
  // Alleen een hersteld tabblad zonder eigen deeplink mag de vorige route overnemen.
  const tabRouteKey=storagePrefix+'-tabroute';
  function rememberTabRoute(){
    if(!site.preferDefaultOnEntry)return;
    const hash=location.hash==='#main'?'':location.hash;
    try{sessionStorage.setItem(tabRouteKey,hash||'#'+(state.productRoute||site.defaultRoute));}catch{}
  }
  function restoreTabRoute(){
    if(!site.preferDefaultOnEntry||location.hash)return;
    const navigation=performance.getEntriesByType('navigation')[0];
    if(!document.wasDiscarded&&!['reload','back_forward'].includes(navigation?.type)&&!navigation?.redirectCount)return;
    try{
      const hash=sessionStorage.getItem(tabRouteKey);
      if(hash&&/^#[a-z0-9_/-]+(?:\?[^#]*)?$/i.test(hash))history.replaceState(history.state,'',hash);
    }catch{}
  }
  restoreTabRoute();
  window.addEventListener('pagehide',rememberTabRoute);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)rememberTabRoute();});
  function readRoute(){
    if(location.hash&&location.hash!=='#main')rememberTabRoute();
    const incoming=location.hash.slice(1) || site.defaultRoute || '';
    if(/^weerbewaking(?:-|$)/.test(incoming)){location.replace('https://meteobewaking.nl/cms/weerbewaking/weerbewaking.html');return {page:'start',type:'',filters:{},q:''};}
    let raw=site.routeAliases?.[incoming] ?? incoming;
    if(site.startOpVierluik && ['menu/start','start','home'].includes(raw.split('?')[0])){
      raw=site.defaultRoute;history.replaceState(null,'','#'+raw);
    }
    const [oldRoute,oldQuery]=raw.split('?');
    function redirectMovedTemperature(tab) {
      if (!Object.hasOwn(movedTemperatureTabs,tab)) return false;
      location.replace('https://meteobewaking.nl/cms/weerbewaking/'+movedTemperatureTabs[tab]);
      return true;
    }
    const start={page:'start',type:'',filters:{},q:''};
    if(byId.has('weerlab-app') && (oldRoute==='weekraster' || (oldRoute==='beta' && new URLSearchParams(oldQuery).get('tab')==='weekraster'))){
      raw='weerlab-app';history.replaceState(null,'','#weerlab-app');
    }
    if (oldRoute==='speciale-mos-mix' && redirectMovedTemperature(new URLSearchParams(oldQuery).get('tab'))) return start;
    if (oldRoute==='beta' && byId.has('speciale-mos-mix')) {
      const params=new URLSearchParams(oldQuery);
      const tab=params.get('tab');
      if (redirectMovedTemperature(tab)) return start;
      if (tab==='temperaturen'||temperatureTabs.has(tab)) {
        let view=tab;
        if(tab==='temperaturen' && params.has('view'))try {
          const saved=new URL(params.get('view'),location.href);
          if(saved.origin===location.origin && /\/beta_temperaturen(?:\.html)?$/.test(saved.pathname))view=saved.hash.slice(1);
        }catch{}
        if (redirectMovedTemperature(view)) return start;
        raw=temperatureRoute(view);
        history.replaceState(null,'','#'+raw);
      }
    }
    // De oude pagina met Europese waarnemingen is opgegaan in Live weer.
    if(byId.has('live-weer') && /^(europa|actueel-eu|actueel\/eu)$/.test(raw.split('?')[0])){
      raw='live-weer';history.replaceState(null,'','#live-weer');
    }
    // De oude modelvergelijkers hebben één opvolger op de voormalige Weerkaart-plek.
    if(/^weerkaarten-(vierluik|hires4|hires6|global4)$/.test(raw.split('?')[0])){
      raw='weerkaart';history.replaceState(null,'','#weerkaart');
    }
    if(/^(?:menu\/)?modellenbespreking$/.test(raw.split('?')[0])){
      raw='menu/verwachting?type=tekst';
      history.replaceState(null,'','#'+raw);
    }
    // Sneeuwverwachting blijft voorlopig uitsluitend binnen BETA.
    if(/^sneeuw-(kans|dek|hoogte|nieuw|soort|toename|onzekerheid|vergelijk)$/.test(raw.split('?')[0]))raw='beta?tab=sneeuw';
    if(raw.split('?')[0]==='weerkaarten-hres10' || (raw.split('?')[0]==='beta' && new URLSearchParams(raw.split('?')[1]||'').get('tab')==='hres10')){history.replaceState(null,'','#menu/verwachting?type=kaarten');return {page:'verwachting',type:'kaarten',filters:{},q:''};}
    if(raw.split('?')[0]==='beta' && new URLSearchParams(raw.split('?')[1]||'').get('tab')==='stormdagen')raw='stormen-windstoten';
    if(raw.split('?')[0]==='beta' && new URLSearchParams(raw.split('?')[1]||'').get('tab')==='wegdek'){
      raw='wegdek';
      history.replaceState(null,'','#wegdek');
    }
    const isMenu=!raw || raw.startsWith('menu/') || ['start','home','nu','terugkijken','favorieten','professioneel','zoeken',...(site.navItems || [])].includes(raw.split('?')[0]);
    if(!isMenu){
      const recordViews={'records-warmedagen':'warmedagen','records-koudedagen':'koudedagen','dagrecords-jaar':'dagrecordsjaar',dagrecordsjaar:'dagrecordsjaar'};
      const recordParent={'dagrecords-jaar':'records',dagrecordsjaar:'records','records-warmedagen':'records','records-koudedagen':'records',droog668:'neerslag668'};
      const product=products.find(p=>new URL(p.href,location.href).hash==='#'+raw.split('?')[0])
        || products.find(p=>p.id===recordParent[raw]);
      if(site.directProducts && !product)return {page:'start',type:'',filters:{},q:''};
      const selectedProduct=recordViews[raw]&&product?{...product,name:recordViews[raw]==='warmedagen'?'Warme dagen tellen':recordViews[raw]==='koudedagen'?'Koude dagen tellen':'Dagrecords per jaar',src:product.src+'&tab='+recordViews[raw]}:product;
      return {page:product?.category || 'start',type:product?.type || '',filters:{},q:'',productRoute:raw,product:selectedProduct};
    }
    const [path,query='']=raw.replace(/^menu\//,'').replace(/^home$/,'start').split('?');
    const params=new URLSearchParams(query);
    const aliases={overzicht:['start',''],kaarten:['verwachting','kaarten'],pluim:['verwachting','pluim'],tekst:['verwachting','tekst'],terug:['terugkijken','terug'],klimaat:['terugkijken','klimaat'],vak:['professioneel','vak']};
    const page=aliases[path]?.[0] || (categories[path]||path==='zoeken'?path:'start');
    const available=categories[page]?.types;
    const candidate=aliases[path]?.[1] || params.get('type');
    const type=available?.find(t=>t[0]===candidate)?.[0] || available?.[0][0] || '';
    const filters={};
    for(const [key] of filterSets[type]||[]){const val=params.get(key);if(val && Object.hasOwn(MENU_LABELS[key],val))filters[key]=val;}
    const historyGroup=page==='terugkijken'&&['dag-maand','records','seizoenen','gemiddelden'].includes(params.get('groep'))?params.get('groep'):'';
    return {page,type,filters,historyGroup,q:page==='zoeken'?(params.get('q')||'').slice(0,180):''};
  }
  function navigate(hash,{replace=false,focus=false,keepScroll=false}={}){
    clearTimeout(searchTimer);
    if(location.hash!==hash) history[replace?'replaceState':'pushState'](null,'',hash);
    window.addEventListener('storage',event=>{if(!personal&&event.key===storagePrefix+'-saved-pages'){savedPages=readSavedPages();renderNav();refreshPageActions();if(!state.productRoute)render();}});
  state=readRoute();render();
    trackPersonalProduct();
    if(!keepScroll)window.scrollTo({top:0,behavior:'instant'});
    if(focus)(state.productRoute?$('#product-title'):main.querySelector('h1'))?.focus({preventScroll:true});
  }
  function navLink(id){const cat=categories[id];return `<a class="nav-link" href="${id==='start'&&site.startOpVierluik?overviewHash:'#'+id}" data-route="${id}" ${state.page===id?'aria-current="page"':''}>${icon(cat.icon)}<span>${cat.name}</span>${id==='favorieten'?`<span class="nav-count">${favoriteCount()}</span>`:''}</a>`;}
  function renderNav(){
    $('#desktop-nav').innerHTML=navLink('start')+'<div class="nav-label">Ontdek het weer</div>'+(site.navItems || ['nu','verwachting','terugkijken']).map(navLink).join('')+'<div class="nav-divider"></div>'+navLink('favorieten');
    const appLink=$('.sidebar .nav-weerlab-app');
    $('.sidebar-bottom [data-route="professioneel"]')?.setAttribute('aria-current',state.page==='professioneel'?'page':'false');
    $('#mobile-nav').innerHTML=['start',...(site.navItems || ['nu','verwachting','terugkijken'])].map(id=>`<a href="${id==='start'&&site.startOpVierluik?overviewHash:'#'+id}" ${state.page===id?'aria-current="page"':''}>${icon(categories[id].icon)}<span>${categories[id].name}</span></a>`).join('')+`<button id="open-menu" aria-haspopup="dialog" aria-controls="menu-dialog" aria-expanded="${dialog.open}">${icon('menu')}<span>Menu</span></button>`;
    const extraLinks=site.extraLinks || [{href:'index.html#nieuws',name:'Wat is nieuw'},{href:'index_be.html',name:'Weer in België'},{href:'/cdn-cgi/access/logout',name:'Uitloggen'}];
    const dialogNav=$('#dialog-nav');
    dialogNav.innerHTML=['start',...(site.navItems || ['nu','verwachting','terugkijken']),'favorieten',...(categories.professioneel?['professioneel']:[])].map(navLink).join('')+extraLinks.map(link=>`<a href="${escape(link.href)}" class="nav-link"${link.product?` data-product-link="${escape(link.product)}"`:''}>${link.icon?icon(link.icon):''}${link.prefix?`<span aria-hidden="true">${escape(link.prefix)}</span>`:''}${escape(link.name)}</a>`).join('');
    const editorial = document.querySelector('.sidebar-bottom .nav-redactie');
    if (editorial) dialogNav.insertBefore(editorial.cloneNode(true), dialogNav.querySelector('[href="index.html#nieuws"]'));
    // De groepen "Snel naar" en "Winter" staan één keer in index.html; het
    // mobiele menu krijgt een kopie, zodat beide menu's dezelfde indeling houden.
    const dialogAnchor=dialogNav.querySelector('[data-route="professioneel"]')||dialogNav.querySelector('[href="index.html#krantenredactie"]')||dialogNav.querySelector('[href="index.html#nieuws"]');
    for(const group of document.querySelectorAll('.sidebar>.nav-group')){
      const copy=group.cloneNode(true);
      copy.removeAttribute('aria-labelledby');
      const label=copy.querySelector('.nav-label');
      if(label){copy.setAttribute('aria-label',label.textContent);label.removeAttribute('id');}
      dialogNav.insertBefore(copy,dialogAnchor);
    }
    if(appLink)dialogNav.insertBefore(appLink.cloneNode(true),dialogAnchor);
    if(dialogAnchor?.dataset.route==="professioneel"&&dialogNav.querySelector(".nav-professionals-plain"))dialogAnchor.remove();
    const productId=state.product?.id;
    const isWarning=productId==='waarschuwingen'||productId==='waarschuwingen-archief';
    document.querySelectorAll('[data-product-link]').forEach(link=>{
      const active=link.dataset.productLink===productId||(link.dataset.productLink==='waarschuwingen'&&isWarning);
      if(active)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    });
    const warningViews=$('.warning-views');
    if(warningViews){
      warningViews.hidden=!isWarning;
      warningViews.querySelectorAll('[data-warning-view]').forEach(link=>{
        if(link.dataset.warningView===productId)link.setAttribute('aria-current','page');
        else link.removeAttribute('aria-current');
      });
    }
  }
  function pin(p){const pinned=favorites.includes(p.id);return `<button class="pin-button" data-pin="${p.id}" ${personal&&!personal.ready()?'disabled':''} aria-pressed="${pinned}" aria-label="${escape(p.name)} ${pinned?'verwijderen uit':'toevoegen aan'} favorieten" title="${pinned?'Verwijderen uit':'Toevoegen aan'} favorieten">${icon('star')}</button>`;}
  function productCard(p,{featured=false}={}){
    const quickNames={radar:['Radar & buien','Waar regent het nu?'],modelkaarten:['Weerkaarten','De komende uren en dagen'],'pluim-viewer':['Weerpluim','De verwachting voor jouw plaats'],actueel:['Waarnemingen','Het gemeten weer in Nederland']};
    const [name,description]=featured?(quickNames[p.id] || [p.name,p.description]):[p.name,p.description];
    return `<article class="product-card tile${featured?' tile-featured':''}" data-product="${p.id}"><a class="card-link" href="${escape(p.href)}"><span class="tile-icon">${icon(featured&&{modelkaarten:'map',actueel:'thermometer'}[p.id]||productIcon(p))}</span><span class="card-copy"><h3 class="card-title">${escape(name)}</h3><p>${escape(description)}</p>${p.restricted?`<span class="product-meta">${icon('lock')}Afgeschermde tool</span>`:''}</span>${icon('arrow','tile-arrow')}</a>${pin(p)}</article>`;
  }
  function productRow(p,context=false){return `<article class="product-row" data-product="${p.id}"><a class="row-link" href="${escape(p.href)}"><span class="row-icon">${icon(productIcon(p))}</span><span class="row-copy"><strong>${escape(p.name)}</strong><p>${escape(p.description)}</p>${context?`<span class="product-meta">${escape(typeNames[p.type])}</span>`:''}${p.restricted?`<span class="product-meta">${icon('lock')}Afgeschermde tool</span>`:''}</span>${icon('arrow','arrow')}</a>${pin(p)}</article>`;}
  function productCollection(list,mode=view,context=false){return `<div class="${mode==='cards'?'catalogue-grid':'product-list'}">${list.map(p=>mode==='cards'?productCard(p):productRow(p,context)).join('')}</div>`;}
  function heading(title,description,eyebrow){return `<div class="page-heading"><div>${eyebrow?`<div class="eyebrow">${escape(eyebrow)}</div>`:''}<h1 tabindex="-1">${escape(title)}</h1><p>${escape(description)}</p></div></div>`;}
  function favoriteChips(){return [...savedPages.map(p=>({href:p.url,name:p.title})),...favorites.map(id=>byId.get(id))].slice(0,4).map(p=>`<a class="favorite-chip" href="${escape(p.href)}">${escape(p.name)}${icon('chevron')}</a>`).join('');}

  const HOME_STATIONS = ['Rotterdam Airport','De Bilt','Eelde','Maastricht'];
  const homeWeatherCache = new Map();
  function weatherRequest(file){
    const cached=homeWeatherCache.get(file);
    if(cached && Date.now()-cached.time<120000)return cached.promise;
    const url=new URL(file,/^(localhost|127\.)/.test(location.hostname)?location.origin:'https://data.weerlab.nl/');
    const promise=fetch(url,{cache:'no-cache',signal:AbortSignal.timeout(8000)}).then(r=>{if(!r.ok)throw Error(r.status);return r.json();});
    homeWeatherCache.set(file,{time:Date.now(),promise});
    promise.catch(()=>{if(homeWeatherCache.get(file)?.promise===promise)homeWeatherCache.delete(file);});
    return promise;
  }
  function homeWeather(){
    return '<section class="home-weather" aria-label="Weer op dit moment"><label>Nu bij <select id="home-station" aria-label="Kies een KNMI-meetstation">'+HOME_STATIONS.map(s=>'<option>'+s+'</option>').join('')+'</select></label><div class="home-observation" id="home-observation" role="status">KNMI-meting laden…</div><a id="home-warning" href="index.html#waarschuwingen">KNMI-waarschuwingen ↗</a></section>';
  }
  async function renderHomeWeather(){
    const select=$('#home-station'), obs=$('#home-observation'), link=$('#home-warning');
    if(!select || !obs || !link)return;
    const selected=readStorage('weerlab-home-station','Rotterdam Airport');
    if(HOME_STATIONS.includes(selected))select.value=selected;
    const format=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1});
    const clock=new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    let observations=null, failed=false;
    const show=()=>{
      if(!obs.isConnected)return;
      if(failed){obs.textContent='Meting niet beschikbaar';return;}
      if(!observations){obs.textContent='KNMI-meting laden…';return;}
      const station=observations.stations?.[select.value], rows=station?.historie;
      if(!Array.isArray(rows)){obs.textContent='Meting niet beschikbaar';return;}
      const now=Date.now();
      const last=[...rows].reverse().find(x=>Number.isFinite(x.ta)&&Number.isFinite(Date.parse(x.t))&&Date.parse(x.t)<=now+120000);
      if(!last||now-Date.parse(last.t)>45*60000){obs.textContent='Geen recente KNMI-meting';return;}
      const rain=Number.isFinite(last.rg)&&last.rg>=0?last.rg/6:null;
      obs.replaceChildren();
      const temp=document.createElement('strong');temp.textContent=format.format(last.ta)+' °C';
      const code=last===rows.at(-1)?station.ww:null;
      const phenomenon=code===null?null:code>=90?'Onweer gemeld':[47,48,54,55,56,64,65,66].includes(code)?'IJzel gemeld':code>=70&&code<=78||code>=85&&code<=87||code===45||code===46?'Sneeuw gemeld':code>=60&&code<=63||code>=67&&code<=68||code>=80&&code<=84||code>=40&&code<=44?'Regen gemeld':code>=50&&code<=58?'Motregen gemeld':null;
      obs.append(temp,' · '+clock.format(new Date(last.t))+' · ');
      if(rain!==null)obs.append(rain===0?'Droog in de laatste 10 min':(rain<0.1?'<0,1':format.format(rain))+' mm in 10 min');
      else if(phenomenon)obs.append(phenomenon);
      else {const radar=document.createElement('a');radar.href='index.html#radar';radar.textContent='Bekijk buienradar';obs.append(radar);}
    };
    select.addEventListener('change',()=>{save('weerlab-home-station',select.value);show();});
    weatherRequest('actueel.json').then(data=>{observations=data;show();},()=>{failed=true;show();});
    Promise.all([weatherRequest('waarschuwingen.json'),import('./knmi-warning-core.mjs?v=20261014-polygons')]).then(([data,warning])=>{
      if(!link.isConnected)return;
      warning.assertFeed(data);
      const now=Date.now();
      // National alert, separate from the selected observation station.
      if(data.mode!=='polygons' || Object.keys(data.errors||{}).length)return;
      const upcoming=warning.liveWarnings(data.warnings,now);
      const active=upcoming.filter(w=>Date.parse(w.onset)<=now);
      const strongest=list=>list.reduce((max,w)=>warning.rank[w.code]>warning.rank[max]?w.code:max,'groen');
      const code=strongest(active.length?active:upcoming);
      link.dataset.level=code;
      link.textContent=code==='groen'?'Geen KNMI-waarschuwingen':(active.length?'KNMI: code ':'KNMI: later code ')+code+' in Nederland';
    }).catch(()=>{if(link.isConnected)link.textContent='KNMI-status niet beschikbaar ↗';});
  }

  function home(){
    const browse=site.browse || [
      {id:'nu',description:'Wat gebeurt er op dit moment?',links:[['radar','Radar & buien'],['live-weer','Live weer'],['satelliet','Satellietbeelden']]},
      {id:'verwachting',description:'Wat kun je de komende dagen verwachten?',links:[['#verwachting?type=kaarten','Weerkaarten'],['#verwachting?type=pluim','Pluimen & kansen'],['#verwachting?type=tekst','Weerbericht']]},
      {id:'terugkijken',description:'Zoek een eerdere dag, tel warme dagen of bekijk records.',links:[['archief','Weer op een datum'],['records','Records & dagen tellen'],['#terugkijken?type=alles','Alle onderwerpen']]},
    ];
    return heading(site.homeTitle || 'Jouw weeroverzicht',site.homeDescription || 'Snel naar de kaarten, verwachtingen en metingen die je zoekt.',site.welcome || 'Welkom bij Weerlab')+
      (site.homeWeather?homeWeather():'')+
      `<section aria-labelledby="quick-title"><div class="section-heading"><h2 id="quick-title">Snel naar</h2><p>Direct naar je weerinformatie</p></div><div class="quick-grid">${(site.quickProducts || ['radar','modelkaarten','pluim-viewer','actueel']).map(id=>productCard(byId.get(id),{featured:true})).join('')}</div></section>
      <section class="home-favorites" aria-label="Jouw favorieten"><span class="favorites-label">${icon('star')}Jouw favorieten</span><div class="favorite-chips">${favoriteCount()?favoriteChips():'<span class="favorites-label">Bewaar een onderdeel met het sterretje.</span>'}</div><a class="quiet-link" href="#favorieten">${favoriteCount()>4?'Alle '+favoriteCount():'Bekijken'}${icon('arrow')}</a></section>
      <section aria-labelledby="browse-title"><div class="section-heading"><h2 id="browse-title">Ontdek Weerlab</h2><p>Alles op een logische plek</p></div><div class="category-grid">${browse.map(c=>`<div class="category-block" data-category="${c.id}"><div class="category-title">${icon(categories[c.id].icon)}<h2>${categories[c.id].name}</h2></div><p>${c.description}</p><div class="category-links">${c.links.map(([id,label])=>`<a href="${escape(id.startsWith('#')?id:byId.get(id).href)}">${label}${icon('chevron')}</a>`).join('')}</div><a class="quiet-link" href="#${c.id}">Alles bekijken${icon('arrow')}</a></div>`).join('')}</div></section>`;
  }
  function isInType(p){
    if(p.category!==state.page)return false;
    // Kansenpluim staat al in Pluimstudio. Behoud de oude route en favorieten.
    if(p.id==='kansenpluim' && byId.has('pluimstudio'))return false;
    if(!state.type || state.page==='terugkijken'&&state.type==='alles')return true;
    const sections={beeld:'Beeld',metingen:'Metingen',water:'Water & kust',analyse:'Analyse',tv:'TV / uitzending',studio:'Studio (afgeschermd)'};
    return sections[state.type]?p.section===sections[state.type]:p.type===state.type || p.alsoTypes?.includes(state.type);
  }
  function matchesFilters(p,filters=state.filters){return Object.entries(filters).every(([key,value])=>p.facets[key]?.includes(value));}
  function controls(count,{filters=false}={}){
    const n=Object.keys(state.filters).length;
    return `<div class="catalogue-toolbar"><p>${count} ${count===1?'onderdeel':'onderdelen'}</p><div class="toolbar-actions">${filters?`<button class="button" id="toggle-filters" aria-expanded="${filterOpen}" aria-controls="filters">${icon('filter')}Verfijnen${n?' · '+n:''}</button>`:''}<div class="view-switch" role="group" aria-label="Weergave"><button data-view="cards" aria-label="Kaartweergave" title="Kaartweergave" aria-pressed="${view==='cards'}">${icon('grid')}</button><button data-view="list" aria-label="Lijstweergave" title="Lijstweergave" aria-pressed="${view==='list'}">${icon('list')}</button></div></div></div>`;
  }
  function filterPanel(base){
    const entries=filterSets[state.type];if(!entries)return '';
    const n=Object.keys(state.filters).length;
    return `<div class="filter-panel" id="filters" ${filterOpen?'':'hidden'}><p class="filter-intro">Welke weerinformatie zoek je?</p><div class="filter-fields">${entries.map(([key,label])=>{
      const values=Object.entries(MENU_LABELS[key]).filter(([value])=>base.some(p=>p.facets[key]?.includes(value)));
      return `<label for="filter-${key}">${label}<select id="filter-${key}" data-filter="${key}"><option value="">Alle ${key==='gebied'?'gebieden':key==='model'?'modellen':key==='veld'||key==='grootheid'?'weerelementen':'opties'}</option>${values.map(([value,name])=>{
        const other={...state.filters,[key]:value};const count=base.filter(p=>matchesFilters(p,other)).length;
        return `<option value="${value}" ${state.filters[key]===value?'selected':''} ${count===0 && state.filters[key]!==value?'disabled':''}>${escape(name)}${count===0?' · geen combinatie':''}</option>`;
      }).join('')}</select></label>`;
    }).join('')}</div><div class="filter-footer"><p>Toont de onderdelen waarin deze informatie beschikbaar is.</p><button class="button" data-reset-filters ${n?'':'disabled'}>Wis filters</button></div></div>${n?`<div class="active-filters" aria-label="Gekozen filters">${Object.entries(state.filters).map(([key,value])=>`<button class="filter-chip" data-remove-filter="${key}" aria-label="Filter ${escape(MENU_LABELS[key][value])} verwijderen">${escape(MENU_LABELS[key][value])}${icon('close')}</button>`).join('')}</div>`:''}`;
  }
  function empty(title,text,action){return `<div class="empty">${icon(state.page==='favorieten'?'star':'search')}<h2>${escape(title)}</h2><p>${escape(text)}</p><div class="empty-actions">${action}</div></div>`;}
  function historyCatalogue(){
    const groups=[
      ['dag-maand','Dag & maand','Hoe was het weer op een dag of in een maand?','history',['archief','klimaatarchief','maandbeeld','maandoverzicht']],
      ['records','Records & bijzondere dagen','Zoek uitzonderlijk weer en vergelijk metingen.','chart',['records','stormen-windstoten','dagrecords','jaaruitersten','extremen','feestdagen']],
      ['seizoenen','Seizoenen & droogte','Volg warmte, kou, daglicht en neerslagtekort.','sun',['winter','sneeuwdekarchief','zomerstatistieken','hittegolven','eerstelaatste','daglengte','droogte']],
      ['gemiddelden','Gemiddelden & neerslag','Wat is normaal, en hoe nat of droog was het?','water',['klimaatdashboard','klimaattabellen','normalen','neerslag668','p13']],
    ];
    const visible=p=>state.type==='alles'||p.type===state.type;
    const availableGroups=groups.map(g=>[...g.slice(0,4),g[4].map(id=>byId.get(id)).filter(p=>p&&visible(p))]).filter(g=>g[4].length);
    const selected=availableGroups.filter(g=>!state.historyGroup||g[0]===state.historyGroup);
    const shortcuts=[['records-warmedagen','Warme dagen tellen','Kies station en jaar · vanaf 20 °C','thermometer'],['archief','Weer op een datum','Open een historische dagkaart','history'],['records','Een record zoeken','Hoogste en laagste metingen','chart']];
    let html=heading('Terugkijken','Het weer van een eerdere dag, warme dagen tellen of een record zoeken: kies hieronder wat je wilt weten.');
    html+=`<section class="history-start" aria-labelledby="history-start-title"><h2 id="history-start-title">Snel naar</h2><div class="history-shortcuts">${shortcuts.map(([route,title,description,symbol])=>`<a href="index.html#${route}"><span class="history-shortcut-icon">${icon(symbol)}</span><span><strong>${title}</strong><small>${description}</small></span>${icon('arrow')}</a>`).join('')}</div></section>`;
    if(state.type!=='alles')html+=`<div class="history-selection"><span>Je bekijkt: <strong>${state.type==='terug'?'Metingen & archief':'Records & klimaat'}</strong></span><a href="${routeUrl('terugkijken','alles')}">Toon alle onderwerpen ${icon('arrow')}</a></div>`;
    html+=`<nav class="history-jumps" aria-label="Onderwerpen binnen Terugkijken"><span>Kies onderwerp:</span><a href="${routeUrl('terugkijken',state.type)}" ${!state.historyGroup?'aria-current="page"':''}>Alles</a>${availableGroups.map(([id,title,,symbol])=>`<a href="${routeUrl('terugkijken',state.type,{groep:id})}" ${state.historyGroup===id?'aria-current="page"':''}>${icon(symbol)}${escape(title)}</a>`).join('')}</nav>`;
    html+=`<div class="history-groups${state.historyGroup?' single-group':''}">${selected.map(([id,title,description,symbol,items])=>`<section class="history-group" aria-labelledby="history-${id}"><div class="history-group-heading"><span>${icon(symbol)}</span><div><h2 id="history-${id}" tabindex="-1">${escape(title)}</h2><p>${escape(description)}</p></div></div>${productCollection(items,'list')}</section>`).join('')}</div>`;
    html+='<details class="history-help"><summary>Wat is het verschil tussen een dagrecord en een warme dag?</summary><p>Een warme dag heeft een maximumtemperatuur van minstens 20 °C. Die dag hoeft geen record te zijn. Een dagrecord is de hoogste of laagste meting voor een kalenderdag binnen de meetreeks. Bij elk onderdeel staat de meetperiode; een lopend jaar is nog onvolledig.</p></details>';
    return html;
  }
  function catalogue(){
    if(state.page==='terugkijken'&&!site.directProducts)return historyCatalogue();
    const cat=categories[state.page];
    const base=state.page==='favorieten'?favorites.map(id=>byId.get(id)):products.filter(p=>isInType(p)&&!(state.page==='professioneel'&&p.id==='krantenredactie'));
    const result=base.filter(p=>matchesFilters(p));
    const climate=state.page==='terugkijken' && state.type==='klimaat';
    const archive=state.page==='terugkijken' && state.type==='terug';
    const maps=!site.directProducts && state.page==='verwachting' && state.type==='kaarten';
    if(maps){const order={'speciale-mos-mix':-2,'mosmix-werkstation':-1,'mosmix-minikaarten':0,'mosmix-parameter':1,'mosmix-neerslagkans':2};result.sort((a,b)=>(order[a.id]??3)-(order[b.id]??3));}
    let html=heading(climate?'Records & klimaat':archive?'Maand & archief':cat.title,climate?'Van uitzonderlijk weer tot het langjarig gemiddelde. Kies wat je wilt onderzoeken.':archive?'Bekijk de maandbalans, volg het seizoen en zoek het weer van een eerdere dag terug.':cat.description,cat.name);
    if(state.page==='favorieten')html+=savedPagesSection();
    if(cat.types)html+=`<nav class="subnav" aria-label="${cat.name}: onderwerpen">${cat.types.map(([type,name])=>`<a href="${routeUrl(state.page,type)}" ${state.type===type?'aria-current="page"':''}>${name}</a>`).join('')}</nav>`;
    if(climate)html+=`<aside class="climate-guide"><span>${icon('chart')}</span><div><strong>Het weer in context</strong><p>Records en metingen worden aangevuld zodra brondata beschikbaar zijn. Klimaatnormalen hebben de vaste referentieperiode <b>1991–2020</b>. De gegevensdatum staat bij het onderdeel.</p></div></aside>`;
    if(archive)html+=`<aside class="climate-guide"><span>${icon('chart')}</span><div><strong>Van dagkaart tot seizoensbalans</strong><p>Kies een landelijk overzicht of bekijk één station in detail. Bij elk onderdeel staan de meetperiode en de bron; recente dagen kunnen nog worden aangevuld.</p></div></aside>`;
    if(maps)html+=`<nav class="maps-shortcuts" aria-label="Snel naar weerkaarten"><a href="index.html#speciale-mos-mix">${icon('map')}<span><strong>MOS/MIX</strong><small>Weerlab en DWD op één pagina</small></span>${icon('arrow')}</a><a href="index.html#weerkaarten-modelkaarten">${icon('cloud')}<span><strong>Modelkaarten</strong><small>Uur voor uur vooruit</small></span>${icon('arrow')}</a><a href="index.html#weerkaart">${icon('grid')}<span><strong>Vergelijken</strong><small>Vier modellen op dezelfde tijd</small></span>${icon('arrow')}</a></nav>`;
    html+=controls(result.length+(state.page==='favorieten'?savedPages.length:0),{filters:!!filterSets[state.type]})+filterPanel(base);
    if(!result.length&&state.page==='favorieten'&&savedPages.length)return html;
    if(!result.length)return html+empty(state.page==='favorieten'?'Maak Weerlab een beetje van jou':'Geen onderdelen bij deze combinatie',state.page==='favorieten'?'Tik op het sterretje bij een onderdeel. Je favorieten worden in deze browser bewaard.':'Verwijder een filter om meer weerinformatie te zien.',state.page==='favorieten'?'<a class="button button-primary" href="#start">Ontdek Weerlab</a>':'<button class="button button-primary" data-reset-filters>Alle filters wissen</button>');
    if(maps){
      const groups=[['Nederland · MOS/MIX','Statistisch nabewerkte stationsverwachtingen. De kaartkleuren tussen stations zijn een ruimtelijke schatting.',p=>p.facets.model?.includes('mosmix')],['Nederland · modelkaarten','Gedetailleerde verwachtingen per uur. Vergelijk modellen én weerelementen.',p=>!p.facets.model?.includes('mosmix') && p.facets.gebied?.includes('nl')],['Europa · overzicht & scenario’s','Bekijk de grote lijn: luchtdruk, fronten, uitzonderlijk weer en onzekerheid.',p=>!p.facets.model?.includes('mosmix') && !p.facets.gebied?.includes('nl')]];
      html+=groups.map(([title,description,match])=>{const items=result.filter(match);return items.length?`<section class="catalogue-section maps-section"><h2>${title}</h2><p class="maps-section-intro">${description}</p>${productCollection(items)}</section>`:'';}).join('');
      html+='<p class="maps-footnote">Controleer in de kaart altijd de modelrun en geldige tijd.</p>';
    }else if(climate || archive || state.page==='nu' && state.type==='nu' || state.page==='professioneel' && state.type==='vak'){
      const secs=[...new Set(result.map(p=>p.section))];
      html+=secs.map(sec=>`<section class="catalogue-section"><h2>${escape(sec==='Beeld'?'Radar & satelliet':sec)}</h2>${productCollection(result.filter(p=>p.section===sec))}</section>`).join('');
    }else html+=productCollection(result);
    return html;
  }
  const normalize=value=>value.toLocaleLowerCase('nl').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/mos[\s/-]*mix/g,'mosmix').replace(/[^a-z0-9]+/g,' ').trim();
  const extraTerms={radar:'regen buien neerslag',nowcast:'regen buien neerslag verwachting',satelliet:'wolken',bliksem:'onweer ontladingen',actueel:'actueel temperatuur stations vandaag',normalen:'klimaat normaal',droogte:'droogte neerslagtekort'};
  const searchIndex=products.map(product=>{
    const {id,name,description,keywords,section,type,category}=product;
    const [labels='',body='']=window.WEERLAB_ZOEKINDEX?.[id]||[];
    return {
      product,title:normalize(name),
      catalog:normalize([name,description,keywords,section,typeNames[type],categories[category].name,extraTerms[id]].join(' ')),
      labels:' '+labels+' ',body:' '+body+' '
    };
  });
  const plumeQuery=/^(?:weer)?pluim(?:en)?$/;
  const rankedTopics=[
    [plumeQuery,['pluim-ens6','kansenpluim','pluim-viewer','pluimstudio']],
    [/^(?:regen|bui|buien|neerslag|regenradar|buienradar|radar)$/,['radar','nowcast','modelkaarten']],
    [/^(?:mist|mistkans|dichte mist|zicht)$/,['speciale-mos-mix','pluim-mist','live-weer']],
    [/^(?:windstoten?|windkracht|wind)$/,['speciale-mos-mix','weerkaart','live-weer']],
    [/^(?:onweer|onweersbuien|bliksemschichten)$/,['bliksem','celltracking','waarschuwingen']],
    [/^ecmwf$/,['weerkaart-europa','pluim-ens6','kansenpluim']],
  ];
  const synonyms={regen:'neerslag',buien:'neerslag',wolken:'bewolking',temperaturen:'temperatuur',windstoten:'windstoot',nachtvorst:'vorst',onweersbuien:'onweer',bliksemschichten:'bliksem',regenbui:'bui',regenbuien:'buien',regenval:'neerslag'};
  function termScore(entry,term){
    const {title,catalog,labels,body}=entry;
    const word=' '+term+' ';
    if((' '+title+' ').includes(word))return 60;
    if(title.includes(term))return 40;
    if((' '+catalog+' ').includes(word))return 30;
    if(catalog.includes(term))return 20;
    if(labels.includes(word))return 14;
    if(body.includes(word))return 8;
    // Ook samengestelde woorden, maar geen korte fragmenten in lange teksten.
    if(term.length>=4 && labels.includes(term))return 5;
    if(term.length>=4 && body.includes(term))return 2;
    return 0;
  }
  function findResults(q){
    const normalized=normalize(q);
    if(!normalized)return [];
    const terms=[...new Set(normalized.split(' '))];
    const pinned=(rankedTopics.find(([rx])=>rx.test(normalized))?.[1]||[]).filter(id=>byId.has(id));
    const results=[];
    for(const entry of searchIndex){
      const {product,title}=entry;
      if(pinned.includes(product.id))continue;
      let total=0;
      for(const term of terms){
        const score=termScore(entry,term) || (Object.hasOwn(synonyms,term)?termScore(entry,synonyms[term])/2:0);
        if(!score){total=0;break;}
        total+=score;
      }
      if(!total)continue;
      // Een vermelding in het nieuwsoverzicht komt na de productpagina zelf.
      if(product.id==='nieuws'&&!title.includes(normalized))total*=0.1;
      results.push({product,score:total+(title===normalized?500:title.startsWith(normalized)?100:0)});
    }
    return [...pinned.map(id=>byId.get(id)),...results.sort((a,b)=>b.score-a.score).map(r=>r.product)];
  }
  function searchPage(){
    const q=state.q.trim();
    if(!q)return heading(site.searchTitle || 'Zoek in heel Weerlab','Zoek op een onderwerp, een weerelement of een model.','Zoeken')+`<div class="search-suggestions">${(site.searchSuggestions || ['Radar','Neerslag','ECMWF','Pluim','Weerrecords']).map(q=>`<a href="#zoeken?q=${encodeURIComponent(q)}">${q}</a>`).join('')}</div>`;
    const results=findResults(q);
    return heading(`Resultaten voor ‘${q}’`,`${results.length} ${results.length===1?'onderdeel':'onderdelen'} gevonden in ${site.searchScope || 'heel Weerlab'}.`,'Zoeken')+(results.length?productCollection(results,'list',true):empty('Geen resultaat gevonden','Probeer een kortere zoekterm, zoals regen, pluim of ECMWF.','<button class="button button-primary" data-clear-query>Opnieuw zoeken</button><a class="button" href="#start">Naar start</a>'));
  }
  function prefixMenuLinks(){
    document.querySelectorAll('a[href^="#"]').forEach(a=>{if(a.id==='product-permalink'||a.hash==='#main'||a.hash.startsWith('#menu/'))return;a.setAttribute('href','#menu/'+a.hash.slice(1));});
  }
  function render(){
    if(state.product?.id!=='weerkaart')window.WeerlabTabIdentity?.reset();
    rememberTabRoute();
    closePageTools();restoringPageView=false;
    renderNav();
    const climate=document.getElementById('wereldklimaat');
    if(state.productRoute==='klimaatdashboard'){
      if(!climate){
        const view=document.createElement('div');
        view.id='wereldklimaat';
        document.body.append(view);
        import('./klimaatdashboard/app.js').then(module=>module.start(view)).catch(()=>location.replace('klimaatdashboard/'));
      }
      return;
    }
    if(climate){climate.cleanup?.();climate.remove();}
    const showingProduct=!!state.productRoute;
    document.body.classList.toggle('personal-open',!!personal&&!showingProduct&&state.page==='favorieten');
    document.body.classList.toggle('product-open',showingProduct);
    document.body.classList.remove('map-focus-open');
    setProductExpanded(false);
    document.body.classList.toggle('vierluik-open', showingProduct && /^(weerkaart|weerkaarten-(vierluik|hires4|hires6|global4))(?:\?|$)/.test(state.productRoute));
    main.hidden=showingProduct;
    $('#product-workspace').hidden=!showingProduct;
    if(showingProduct){renderProduct();prefixMenuLinks();refreshPageActions();trackPersonalProduct();return;}
    lastPersonalProduct='';
    const oldFrame=$('#product-frame');
    if(oldFrame.hasAttribute('src') || oldFrame.dataset.route){
      $('#load-warning')?.remove();
      const blank=oldFrame.cloneNode(false);
      blank.removeAttribute('src');blank.dataset.route='';blank.hidden=true;
      oldFrame.replaceWith(blank);
    }
    main.innerHTML=personal&&state.page==='favorieten'?personal.html():state.page==='start'?home():state.page==='zoeken'?searchPage():catalogue();
    if(search.value!==state.q)search.value=state.q;
    $('#clear-search').hidden=!search.value;
    $('.search-key').hidden=!!search.value;
    document.title=(state.page==='start'?'Jouw weeroverzicht':state.page==='zoeken'?'Zoeken':categories[state.page].name)+' · Weerlab';
    prefixMenuLinks();refreshPageActions();
    if(state.page==='start'&&site.homeWeather)renderHomeWeather();
    // Broken thumbnails degrade to the product icon without blocking navigation.
    main.querySelectorAll('.card-image img').forEach(img=>img.addEventListener('error',()=>{
      const p=byId.get(img.closest('[data-product]').dataset.product);
      img.parentElement.innerHTML=`<span class="image-fallback">${icon(productIcon(p))}</span>`;
    },{once:true}));
  }
  function toggleFavorite(id){
    if(personal){personal.toggle(id);return;}
    const removing=favorites.includes(id);favorites=removing?favorites.filter(x=>x!==id):favorites.concat(id);
    const stored=save(storagePrefix+'-favorites',favorites);
    const focused=document.activeElement;
    const previousIndex=[...main.querySelectorAll('[data-pin]')].indexOf(focused);
    renderNav();
    document.querySelectorAll(`[data-pin="${id}"]`).forEach(button=>{button.setAttribute('aria-pressed',String(!removing));button.setAttribute('aria-label',byId.get(id).name+(!removing?' verwijderen uit':' toevoegen aan')+' favorieten');button.title=(!removing?'Verwijderen uit':'Toevoegen aan')+' favorieten';});
    if(state.page==='start'){
      $('.favorite-chips').innerHTML=favoriteCount()?favoriteChips():'<span class="favorites-label">Bewaar een onderdeel met het sterretje.</span>';
      $('.home-favorites>.quiet-link').innerHTML=(favoriteCount()>4?'Alle '+favoriteCount():'Bekijken')+icon('arrow');
    }
    if(state.page==='favorieten'){
      render();const buttons=[...main.querySelectorAll('[data-pin]')];(buttons[Math.min(Math.max(previousIndex,0),buttons.length-1)] || main.querySelector('h1'))?.focus();
    }
    refreshPageActions();
    say(byId.get(id).name+(removing?' verwijderd uit favorieten':' toegevoegd aan favorieten')+(stored?'':'. Alleen voor deze sessie bewaard.'),true);
  }
  function closeDialog(){clearTimeout(searchTimer);dialog.close();document.body.style.overflow='';$('#open-menu')?.setAttribute('aria-expanded','false');}
  const mobileMenu = matchMedia('(max-width:760px)');
  const searchBox = $('.search-box');
  function placeSearch(){
    if(!mobileMenu.matches && dialog.open)closeDialog();
    (mobileMenu.matches?$('#dialog-search'):$('#sidebar-search')).appendChild(searchBox);
  }
  function showMenu(focusSearch=false){
    if(!dialog.open)dialog.showModal();
    document.body.style.overflow='hidden';
    $('#open-menu')?.setAttribute('aria-expanded','true');
    renderMenuSearch();
    (focusSearch?search:$('#close-menu')).focus();
  }
  function focusSearch(){
    setProductExpanded(false);
    if(document.body.classList.contains('map-focus-open')){
      document.body.classList.remove('map-focus-open');
      $('#product-frame').contentWindow?.postMessage({type:'weerlab-weerkaarten-focus-exit'},location.origin);
    }
    if(mobileMenu.matches)showMenu(true);
    search.focus();search.select();
  }
  function renderMenuSearch(){
    const q=search.value.trim(), results=$('#dialog-search-results');
    results.hidden=!q;$('#dialog-nav').hidden=!!q;
    if(!q){results.replaceChildren();return;}
    const matches=findResults(q);
    results.innerHTML=matches.slice(0,8).map(p=>`<a href="${escape(p.href)}">${escape(p.name)}<small>${escape(p.description)}</small></a>`).join('') || '<p>Geen resultaten. Probeer een andere zoekterm.</p>';
    if(matches.length>8)results.innerHTML+=`<a href="#menu/zoeken?q=${encodeURIComponent(q)}">Alle ${matches.length} resultaten bekijken</a>`;
  }
  // Beeldvullend: echte browser-fullscreen op de productruimte, zodat kopbalk,
  // menu en browserbalken verdwijnen. Waar de Fullscreen API ontbreekt (iPhone)
  // of wordt geweigerd, geeft dezelfde klasse een schermvullende CSS-weergave.
  const fsOrigin=location.protocol==='file:'?'*':location.origin;
  let fsViaApi=false;
  function notifyProductFullscreen(){
    $('#product-frame').contentWindow?.postMessage({type:'weerlab-fullscreen-state',active:document.body.classList.contains('product-expanded')},fsOrigin);
  }
  function setProductExpanded(active){
    const was=document.body.classList.contains('product-expanded');
    document.body.classList.toggle('product-expanded',active);
    if(!active)document.body.classList.remove('product-fs-own-ui');
    const button=$('#product-expand');
    button.setAttribute('aria-pressed',String(active));
    button.setAttribute('aria-label',active?'Sluit beeldvullend':'Toon deze pagina beeldvullend');
    button.title=active?'Sluit beeldvullend (Escape)':'Beeldvullend';
    button.querySelector('.expand-label').textContent=active?'Sluiten':'Beeldvullend';
    button.firstElementChild.textContent=active?'✕':'⛶';
    const ws=$('#product-workspace');
    if(active&&!document.fullscreenElement){
      const request=ws.requestFullscreen||ws.webkitRequestFullscreen;
      if(request&&document.fullscreenEnabled!==false){
        try{Promise.resolve(request.call(ws,{navigationUI:'hide'})).catch(()=>{});}catch{}
      }
    }else if(!active&&document.fullscreenElement){
      fsViaApi=false;
      document.exitFullscreen().catch(()=>{});
    }
    if(active!==was)notifyProductFullscreen();
  }
  document.addEventListener('fullscreenchange',()=>{
    if(document.fullscreenElement===$('#product-workspace')){fsViaApi=true;return;}
    // Esc of de browser sloot fullscreen: herstel de gewone paginaweergave.
    if(!document.fullscreenElement&&fsViaApi){fsViaApi=false;setProductExpanded(false);}
  });
  mobileMenu.addEventListener('change',placeSearch);
  placeSearch();
  new ResizeObserver(()=>{
    const height=$('#mobile-nav').getBoundingClientRect().height;
    // Bewaar de gemeten hoogte terwijl beeldvullend de navigatie tijdelijk verbergt.
    if(height)document.documentElement.style.setProperty('--mobile-nav-height',height+'px');
  }).observe($('#mobile-nav'));
  document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
  document.addEventListener('click',event=>{
    if(event.target.closest('#product-permalink')){const page=currentPageLink();$('#product-permalink').href=page.url;return;}
    if(event.target.closest('#page-copy')){copyPageLink();return;}
    if(event.target.closest('#page-save')){saveCurrentPage();return;}
    const removePage=event.target.closest('[data-remove-page]');if(removePage&&personal){const page=savedPages.find(p=>p.url===removePage.dataset.removePage);if(page)personal.removePage(page.id);return;}if(removePage){savedPages=savedPages.filter(p=>p.url!==removePage.dataset.removePage);save(storagePrefix+'-saved-pages',savedPages);render();say('Pagina verwijderd uit Favorieten.',true);return;}
    const pinButton=event.target.closest('[data-pin]');if(pinButton){toggleFavorite(pinButton.dataset.pin);return;}
    const viewButton=event.target.closest('[data-view]');if(viewButton){view=viewButton.dataset.view;save(storagePrefix+'-view',view);render();main.querySelector(`[data-view="${view}"]`).focus();say(view==='list'?'Lijstweergave':'Kaartweergave');return;}
    if(event.target.closest('#toggle-filters')){filterOpen=!filterOpen;$('#filters').hidden=!filterOpen;$('#toggle-filters').setAttribute('aria-expanded',String(filterOpen));return;}
    const removeFilter=event.target.closest('[data-remove-filter]');
    if(event.target.closest('[data-reset-filters]')||removeFilter){const next={...state.filters};if(removeFilter)delete next[removeFilter.dataset.removeFilter];else Object.keys(next).forEach(key=>delete next[key]);navigate(routeUrl(state.page,state.type,next),{keepScroll:true});$('#toggle-filters')?.focus();say('Filters bijgewerkt');return;}
    if(event.target.closest('#product-fs-exit')){setProductExpanded(false);$('#product-expand').focus({preventScroll:true});return;}
    if(event.target.closest('#product-expand')){setProductExpanded(!document.body.classList.contains('product-expanded'));return;}
    if(event.target.closest('#open-menu')){showMenu();return;}
    if(event.target.closest('#close-menu')){closeDialog();return;}
    if(event.target.closest('[data-clear-query]') || event.target.closest('#clear-search')){clearTimeout(searchTimer);search.value='';if(dialog.open){renderMenuSearch();$('#clear-search').hidden=true;}else navigate(searchOrigin,{replace:true});search.focus();return;}
    const skipLink=event.target.closest('a[href="#main"]');
    if(skipLink && event.button===0 && !event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
      event.preventDefault();(state.productRoute?$('#product-title'):main).focus();return;
    }
    const productLink=event.target.closest('a[href]');
    if(productLink && !event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey && event.button===0){
      const url=new URL(productLink.href,location.href);
      if(url.origin===location.origin && (site.selfPage?url.pathname===new URL(selfPage,location.href).pathname:/\/(?:index(?:\.html)?)?$/.test(url.pathname)) && url.hash && !url.hash.startsWith('#menu/')){
        event.preventDefault();if(dialog.open)closeDialog();navigate(url.hash,{focus:true});return;
      }
    }
    const link=event.target.closest('a[href^="#"]');
    if(link && !event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey && event.button===0){
      if(link.hash==='#main'){event.preventDefault();(state.productRoute?$('#product-title'):main).focus();return;}
      event.preventDefault();if(dialog.open)closeDialog();filterOpen=false;navigate(link.hash,{focus:true});
    }
  });
  document.addEventListener('change',event=>{
    if(!event.target.matches('[data-filter]'))return;
    const key=event.target.dataset.filter,next={...state.filters};
    if(event.target.value)next[key]=event.target.value;else delete next[key];
    const focusId=event.target.id;
    navigate(routeUrl(state.page,state.type,next),{keepScroll:true});$('#'+focusId)?.focus({preventScroll:true});
    say(main.querySelector('.catalogue-toolbar>p').textContent+' bij deze filters');
  });
  search.addEventListener('input',()=>{
    clearTimeout(searchTimer);const q=search.value.slice(0,180);$('#clear-search').hidden=!q;$('.search-key').hidden=!!q;
    searchTimer=setTimeout(()=>{
      if(dialog.open){renderMenuSearch();return;}
      if(state.page!=='zoeken')searchOrigin=location.hash||'#start';
      if(!q.trim()){navigate(searchOrigin,{replace:state.page==='zoeken',keepScroll:true});return;}
      navigate('#menu/zoeken?q='+encodeURIComponent(q),{replace:state.page==='zoeken',keepScroll:true});
      say(`${findResults(q).length} resultaten voor ${q}`);
    },160);
  });
  search.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown'||event.key==='Enter'){
      event.preventDefault();clearTimeout(searchTimer);
      if(search.value.trim()){
        if(state.page!=='zoeken')searchOrigin=location.hash||'#start';
        if(dialog.open)closeDialog();
        if(event.key==='Enter'&&plumeQuery.test(normalize(search.value))&&byId.has('pluim-ens6')){navigate('#pluim-ens6');return;}
        navigate('#menu/zoeken?q='+encodeURIComponent(search.value.slice(0,180)),{replace:state.page==='zoeken',keepScroll:true});
        main.querySelector('.row-link')?.focus();
      }
    }
    if(event.key==='Escape'&&!dialog.open){event.preventDefault();clearTimeout(searchTimer);if(state.page==='zoeken'){search.value='';navigate(searchOrigin,{replace:true});search.focus();}else{search.value='';$('#clear-search').hidden=true;$('.search-key').hidden=false;search.blur();}}
  });
  document.addEventListener('keydown',event=>{
    if(dialog.open)return;
    if(event.key==='Escape' && document.body.classList.contains('product-expanded')){setProductExpanded(false);$('#product-expand').focus();return;}
    const editing=event.target.matches('input,textarea,select,[contenteditable="true"]');
    if(event.key==='/'&&!editing&&!event.ctrlKey&&!event.metaKey || (event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){
      event.preventDefault();focusSearch();return;
    }
    // Pijltjes/Home/End gaan naar de open kaart, ook als de focus nog in het
    // menu staat (bijv. direct na het openen). Het product verwerkt ze zelf.
    if(!editing&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&forwardKeyToProduct(event.key))event.preventDefault();
  });
  function forwardKeyToProduct(key){
    if(!state.productRoute||$('#product-workspace').hidden)return false;
    const frame=$('#product-frame');
    if(!frame||frame.hidden)return false;
    try{
      const doc=frame.contentDocument,win=frame.contentWindow;
      if(!doc||!win)return false;
      doc.dispatchEvent(new win.KeyboardEvent('keydown',{key,code:key,bubbles:true,cancelable:true}));return true;
    }catch{return false;}
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();closeDialog();});
  dialog.addEventListener('keydown',event=>{
    if(event.key!=='Tab')return;
    const focusable=[...dialog.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled)')].filter(el=>el.getClientRects().length);
    const first=focusable[0],last=focusable[focusable.length-1];
    if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();}
    else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first?.focus();}
  });
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeDialog();}});
  window.addEventListener('popstate',()=>{clearTimeout(searchTimer);state=readRoute();filterOpen=false;render();});
  window.addEventListener('hashchange',()=>{if(location.hash==='#main')return;state=readRoute();filterOpen=false;render();});

  function renderProduct(){
    const route=state.productRoute;
    document.body.classList.toggle('vierluik-open', /^(weerkaart|weerkaarten-(vierluik|hires4|hires6|global4))(?:\?|$)/.test(route));
    const title=state.product?.id==='waarschuwingen-archief' ? 'Waarschuwingen' : state.product?.name || 'Weerlab';
    $('#product-title').textContent=title;
    $('#product-permalink').href=selfPage+'#'+route;
    const category=categories[state.page]||categories.start;
    $('#product-back').href='#menu/'+state.page+(state.type&&state.page!=='terugkijken'?'?type='+state.type:'');
    $('#product-back').textContent='← '+category.name;
    if(site.preferDefaultOnEntry && state.product?.id===site.defaultRoute){
      $('#product-back').href=overviewHash;
      $('#product-back').textContent='← Overzicht';
    }
    const previousFrame=$('#product-frame');
    if(state.product?.id==='pluim-ens6plus' && previousFrame.dataset.route?.split('?')[0]==='pluim-ens6plus' && previousFrame.dataset.route!==route){
      previousFrame.dataset.route=route;
      previousFrame.contentWindow?.postMessage({type:'weerlab-ens6-select',query:route.split('?')[1] || ''},location.origin);
    }
    if(previousFrame.dataset.route!==route){
      window.WeerlabTabIdentity?.reset();
      // A new browsing context has no previous about:blank/product entry.
      // Only the shell adds browser-history entries; Back must restore a page,
      // never unload an iframe while leaving its product heading visible.
      restoringPageView=false;
      const frame=previousFrame.cloneNode(false);
      frame.hidden=false;frame.dataset.route=route;frame.title=title;
      frame.src=state.product?.src || 'product-host.html?v=20261221-ticks'+(location.hostname==='127.0.0.1' && new URLSearchParams(location.search).get('localData')==='1'?'&localData=1':'')+ '#'+(window.WeerlabPageLinks?WeerlabPageLinks.without(route):route);
      if(state.product?.id==='weerkaart-europa'){
        const url=new URL(frame.src,location.href),tab=new URLSearchParams(route.split('?')[1]||'').get('tab');
        if(tab==='overzicht')url.hash='overzicht';frame.src=url.href;
      }
      if(state.product?.id==='pluimstudio'){
        const tab=new URLSearchParams(route.split('?')[1]||'').get('tab');
        if(['ecmwf','kansenpluim'].includes(tab)){
          const url=new URL(frame.src,location.href);url.searchParams.set('tab',tab);frame.src=url.href;
        }
      }
      if(state.product?.id==='kansenpluim'){
        const url=new URL(frame.src,location.href), params=new URLSearchParams(route.split('?')[1]);
        for(const key of ['plaats','run'])if(params.has(key))url.searchParams.set(key,params.get(key));
        frame.src=url.href;
      }
      if(state.product?.id==='pluim-ens6plus'){
        const url=new URL(frame.src,location.href),params=new URLSearchParams(route.split('?')[1] || '');
        for(const key of ['run','station','lat','lon'])if(params.has(key))url.searchParams.set(key,params.get(key));
        frame.src=url.href;
      }
      if(state.product?.id==='speciale-mos-mix'){
        const url=new URL(frame.src,location.href);
        const tab=new URLSearchParams(route.split('?')[1]).get('tab');
        if(temperatureTabs.has(tab))url.hash=tab;
        frame.src=url.href;
      }
      if(state.product?.id==='beta'){
        const betaURL=new URL(frame.src,location.href),params=new URLSearchParams(route.split('?')[1]||''),tab=params.get('tab');
        if(tab&&/^[a-z0-9_-]+$/i.test(tab))betaURL.hash=tab;
        frame.src=betaURL.href;
      }
      $('#load-warning')?.remove();
      const checkFrame=()=>{
        if(!frame.isConnected || new URL(frame.src).origin!==location.origin)return false;
        let doc;
        try{doc=frame.contentDocument;}catch{}
        if(doc && doc.URL!=='about:blank'){
          $('#load-warning')?.remove();
          return true;
        }
        if(!$('#load-warning')){
          const notice=document.createElement('div');
          notice.id='load-warning';
          notice.setAttribute('role','alert');
          notice.style.cssText='padding:1rem;text-align:center;line-height:1.6';
          notice.textContent='Deze pagina kon niet worden geopend. Mogelijk moet je opnieuw inloggen. ';
          const retry=document.createElement('button');
          retry.type='button';
          retry.textContent='Weerlab opnieuw laden';
          retry.addEventListener('click',()=>location.reload());
          notice.append(retry);
          frame.before(notice);
        }
        return false;
      };
      const timer=setTimeout(checkFrame,15000);
      frame.addEventListener('load',()=>{clearTimeout(timer);if(!checkFrame())return;if(state.product?.src)wireDirectProduct(frame);wirePageActions(frame);restoreBetaView(frame);restoreSavedState(frame,route);refreshPageActions();});
      previousFrame.replaceWith(frame);
    }
    search.value='';$('#clear-search').hidden=true;$('.search-key').hidden=false;
    if(state.product?.id!=='weerkaart'||previousFrame!==$('#product-frame')||!document.querySelector('link[rel="icon"][href^="data:image/svg+xml,"]'))document.title=title+' · Weerlab';
  }
  // Standalone Belgische producten delen de zoek- en Escape-sneltoetsen met het menu.
  function wireDirectProduct(frame){
    let doc;try{doc=frame.contentDocument;}catch{return;}
    doc?.addEventListener('keydown',event=>{
      if(event.key==='Escape'){setProductExpanded(false);return;}
      const editing=event.target.matches('input,textarea,select,[contenteditable="true"]');
      if(event.key==='/'&&!editing&&!event.ctrlKey&&!event.metaKey || (event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){
        event.preventDefault();focusSearch();
      }
    });
  }
  window.addEventListener('message',event=>{
    const frame=$('#product-frame');
    if(event.source!==frame.contentWindow || (event.origin!==location.origin && !(location.protocol==='file:'&&event.origin==='null')))return;
    if(!state.productRoute || $('#product-workspace').hidden)return;
    queueMicrotask(refreshPageActions);
    const data=event.data;
    if(data?.type==='weerlab-vierluik-tab' && state.product?.id==='weerkaart'){
      window.WeerlabTabIdentity?.apply(data.layer,data.rainHours);return;
    }
    if(data?.type==='weerlab-europa-tab' && state.product?.id==='weerkaart-europa' && ['kaart','overzicht'].includes(data.tab)){
      const hash='#weerkaart-europa'+(data.tab==='overzicht'?'?tab=overzicht':'');
      if(location.hash!==hash)history.replaceState(null,'',hash);
      frame.dataset.route=hash.slice(1);state=readRoute();refreshPageActions();return;
    }
    if(data?.type==='weerlab-kansen-route' && state.product?.id==='kansenpluim'){
      const params=new URLSearchParams();
      if(typeof data.place==='string' && data.place.length<=100 && data.place)params.set('plaats',data.place);
      if(typeof data.run==='string' && /^\d{10}-v\d+$/.test(data.run))params.set('run',data.run);
      const hash='#kansenpluim'+(params.size?'?'+params:'');
      if(location.hash!==hash)history.replaceState(null,'',hash);
      frame.dataset.route=hash.slice(1);state=readRoute();refreshPageActions();return;
    }
    if(data?.type==='weerlab-ens6-route' && state.product?.id==='pluim-ens6plus' && typeof data.query==='string'){
      const input=new URLSearchParams(data.query),params=new URLSearchParams();
      for(const key of ['run','station','lat','lon'])if(input.has(key))params.set(key,input.get(key));
      const hash='#pluim-ens6plus?'+params;
      if(location.hash!==hash)history[data.mode==='push'?'pushState':'replaceState'](null,'',hash);
      frame.dataset.route=hash.slice(1);state=readRoute();
      $('#product-permalink').href=selfPage+hash;
      return;
    }
    if(data?.type==='weerlab-navigate' && typeof data.hash==='string' && /^#(?:[a-z0-9_-]+|menu\/[a-z0-9_-]+(?:\?[^#]*)?)$/i.test(data.hash)){
      navigate(data.hash,{focus:true});return;
    }
    if(data?.type==='weerlab-fullscreen-toggle'){setProductExpanded(!document.body.classList.contains('product-expanded'));return;}
    if(data?.type==='weerlab-fullscreen-query'){notifyProductFullscreen();return;}
    if(data?.type==='weerlab-fullscreen-ui'){document.body.classList.toggle('product-fs-own-ui',Boolean(data.own)&&document.body.classList.contains('product-expanded'));return;}
    if(data?.type==='weerlab-weerkaarten-focus'){document.body.classList.toggle('map-focus-open', Boolean(data.active));return;}
    if(data?.type==='weerlab-focus-search'){focusSearch();return;}
    if(data?.type==='weerlab-product-focus-exit'){setProductExpanded(false);return;}
    if(data?.type!=='weerlab-product-route'||typeof data.hash!=='string'||!/^#[a-z0-9_-]+$/i.test(data.hash))return;
    if(data.hash==='#home'){navigate(overviewHash);return;}
    if(window.WeerlabPageLinks&&WeerlabPageLinks.without(location.hash)===data.hash&&location.hash.includes('wlstate='))return;
    if(data.hash!==location.hash){
      history.pushState(null,'',data.hash);
      frame.dataset.route=data.hash.slice(1);
      state=readRoute();renderNav();renderProduct();prefixMenuLinks();
      $('#product-permalink').href=selfPage+data.hash;
    }
    if(typeof data.title==='string'){$('#product-title').textContent=data.title;frame.title=data.title;document.title=data.title+' · Weerlab';}
    trackPersonalProduct();
  });

  window.addEventListener('storage',event=>{if(!personal&&event.key===storagePrefix+'-saved-pages'){savedPages=readSavedPages();renderNav();refreshPageActions();if(!state.productRoute)render();}});
  state=personal&&!location.hash&&!site.preferDefaultOnEntry?{page:'favorieten',type:'',filters:{},q:''}:readRoute();render();
  if(personal)personal.init(()=>{
    favorites=personal.ids();savedPages=personal.savedPages();
    // Een accountcontrole na sluimerstand hoeft een geopende kaart niet opnieuw op te bouwen.
    if(state.productRoute){
      renderNav();prefixMenuLinks();refreshPageActions();trackPersonalProduct();
    }else{
      state=!location.hash&&!personal.loaded()&&!site.preferDefaultOnEntry?{page:'favorieten',type:'',filters:{},q:''}:readRoute();
      render();
    }
    if(personal.error())say(personal.error(),true);
  });
})();
