// De pagina, het omhullende frame en de kaarten gebruiken dezelfde modelkeuze.
window.WeerlabMosMenu = (() => {
  const titels = {eigen:'MOS/MIX', dwd:'DWD MOS/MIX', tv:'TV kaart', plaats:'Per plaats'};
  // De eerste kaart per model is de standaard. Elke kaart heeft één vaste tab in de URL.
  const eigen = {tx:'tx', tn:'tn', uur:'dagen-uur', t10:'grondtemp',
    grasuur:'dagen-grasuur', bft:'wind', stoot:'dagen-stoot',
    neerslagsom:'neerslagsom', sneeuwkans:'sneeuwkans', zicht:'mist'};
  const dwd = {dwdtx:'dagen-dwdtx', dwdtn:'dagen-dwdtn', dwdt5:'dagen-dwdt5',
    gevoel:'dagen-gevoel', td:'dagen-td', rr:'dagen-rr', kans:'dagen-kans',
    sneeuw:'dagen-sneeuw', sq:'dagen-sq', neff:'dagen-neff', rv:'dagen-rv'};
  const modelKaarten = {eigen:Object.keys(eigen), dwd:Object.keys(dwd), tv:['tv'], plaats:['plaats']};
  const tabs = {...eigen, ...dwd, tv:'tv', plaats:'plaats'};
  const kaarten = new Map(Object.entries(tabs).map(([id,tab]) => [tab,id]));
  const kaartVoor = tab => kaarten.get(tab) || modelKaarten.eigen[0];
  const modelVoor = id => id==='tv'||id==='plaats' ? id : Object.hasOwn(dwd,id) ? 'dwd' : 'eigen';
  return {
    titels, modelKaarten, modelVoor, kaartVoor,
    tabVoor: id => tabs[id],
    titelVoor: tab => tab==='mos'?'MOS & controle':titels[modelVoor(kaartVoor(tab))],
    bekendeTabs: new Set([...kaarten.keys(), 'dagen', 'mos'])
  };
})();
