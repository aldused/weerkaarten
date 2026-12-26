'use strict';
(function (K) {
  // RR1c is de som over het voorafgaande uur. Bewaar alleen de samenvatting per dagdeel.
  function dagdelen(basis, bron, nu) {
    if (!bron?.data || Date.parse(bron.run) !== basis.uitgifte.tijden.dwdRun ||
        Math.abs(nu - Date.parse(bron.run)) > 12 * 36e5) return;
    for (const f of K.FRAMES) {
      const frame = basis.frames[f];
      const delen = frame.nacht
        ? [['vanavond', frame.dag, 18], ['na middernacht', K.plusDag(frame.dag), 0]]
        : [['in de ochtend', frame.dag, 6], ['in de middag', frame.dag, 12]];
      frame.verloop = delen.map(([naam, dag, begin]) => {
        const punten = K.LOCATIES.map(l => {
          const s = bron.data[l.dwd];
          const uren = [];
          s?.tijden_utc?.slice(0, 60).forEach((tijd, i) => {
            const eind = Date.parse(tijd), start = eind - 36e5;
            if (!(eind > nu) || K.localDay(start) !== dag) return;
            const h = K.localUur(start);
            if (h >= begin && h < begin + 6) uren.push(i);
          });
          if (uren.length < 2 || !uren.every(i => Number.isFinite(s.RR1c?.[i]) && Number.isFinite(s.Neff?.[i]))) return null;
          return { eindNat: uren.slice(-2).some(i => s.RR1c[i] >= 0.1), nat: uren.reduce((a,i) => a + s.RR1c[i], 0) >= 0.3,
            wolken: uren.reduce((a,i) => a + s.Neff[i], 0) / uren.length };
        });
        if (punten.includes(null)) return null;
        return { naam, eindNat: punten.filter(p => p.eindNat).length, nat: punten.filter(p => p.nat).length,
          wolken: punten.reduce((a,p) => a + p.wolken, 0) / punten.length };
      });
    }
  }

  const weer = {
    zonnig: ['schijnt de zon', 'is het helder'],
    'licht-bewolkt': ['is er veel ruimte voor de zon', 'zijn er brede opklaringen'],
    'half-bewolkt': ['wisselen zon en wolken elkaar af', 'zijn er wolkenvelden en opklaringen'],
    bewolkt: ['is het bewolkt'], mist: ['kan het mistig zijn'],
    'lichte-regen': ['valt af en toe wat regen'], regen: ['regent het enige tijd'],
    'zware-regen': ['kan het flink regenen'], buien: ['vallen er een paar buien'],
    onweer: ['is er kans op onweer'], 'natte-sneeuw': ['kan er natte sneeuw vallen'],
    'winterse-buien': ['trekken er winterse buien over'], sneeuw: ['kan het sneeuwen'],
    sneeuwbuien: ['kunnen er sneeuwbuien vallen']
  };
  const richting = 'noord noordnoordoost noordoost oostnoordoost oost oostzuidoost zuidoost zuidzuidoost zuid zuidzuidwest zuidwest westzuidwest west westnoordwest noordwest noordnoordwest';
  const windnamen = Object.fromEntries(K.RICHTINGEN.map((r,i) => [r, richting.split(' ')[i]]));
  const plaats = l => l.id === 'twente' ? 'in Twente' : 'in ' + l.naam;
  const hoofd = s => s[0].toUpperCase() + s.slice(1);

  function lucht(frame, rijen) {
    const symbolen = rijen.map(r => r.sym);
    const zin = s => weer[s][Number(frame.nacht)] || weer[s][0];
    const gewoon = ['zonnig','licht-bewolkt','half-bewolkt','bewolkt','lichte-regen','regen','buien'];
    const [a,b] = frame.verloop || [];
    if (b && symbolen.every(s => gewoon.includes(s)) && !rijen.some(r => r.aangepast?.sym)) {
      const wolken = p => zin(p.wolken >= 82 ? 'bewolkt' : p.wolken >= 45 ? 'half-bewolkt' : p.wolken >= 15 ? 'licht-bewolkt' : 'zonnig');
      const nat = p => p.nat <= 2 ? 'kan er plaatselijk wat regen vallen' : 'regent het op veel plaatsen';
      if (frame.nacht && b.nat >= 4 && b.eindNat <= 2) return 'Vannacht regent het eerst op veel plaatsen. Tegen de ochtend wordt het grotendeels droog.';
      if (a && a.nat >= 3 && !b.nat) return hoofd(a.naam) + ' ' + nat(a) + '. ' + hoofd(b.naam) + ' wordt het overwegend droog.';
      if (a && !a.nat && b.nat) return hoofd(a.naam) + ' blijft het op de meeste plaatsen droog. ' + hoofd(b.naam) + ' ' + nat(b) + '.';
      if (!a?.nat && !b.nat) {
        if (a && a.wolken < 70 && b.wolken >= 82) return frame.nacht ? 'Vanavond zijn er opklaringen. Na middernacht neemt de bewolking toe.' : (frame.frame === 'morgen' ? 'Morgenochtend' : 'Vanochtend') + ' is er nog ruimte voor de zon. In de middag overheerst de bewolking.';
        if (a && a.wolken - b.wolken > 35) return frame.titel + ' ' + wolken(a) + '. ' + hoofd(b.naam) + ' breekt de bewolking op.';
        return frame.titel + ' ' + wolken(b) + (symbolen.some(s => gewoon.indexOf(s) >= 4) ? ', maar op de meeste plaatsen blijft het droog.' : '.');
      }
    }
    const groepen = [...new Set(symbolen)].sort((x,y) => symbolen.filter(s => s === y).length - symbolen.filter(s => s === x).length);
    if (groepen.length === 1) return frame.titel + ' ' + zin(groepen[0]) + '.';
    const bijzonder = groepen.filter(s => !gewoon.slice(0,4).includes(s));
    if (!bijzonder.length) return frame.nacht ? 'Vannacht zijn er wolkenvelden, maar ook opklaringen.' : frame.titel + ' laat de zon zich op de ene plek vaker zien dan op de andere.';
    const s = bijzonder.find(s => !gewoon.includes(s)) || bijzonder[0];
    const waar = rijen.filter(r => r.sym === s);
    return frame.titel + ' ' + zin(s) + (waar.length <= 2 ? ' ' + waar.map(plaats).join(' en ') : '') + '.';
  }

  function bericht(frame, waarden) {
    const rijen = K.LOCATIES.map(l => ({...l,...waarden[l.id]}));
    if (rijen.some(r => r.ontbreekt.length)) return '';
    const temp = [...rijen].sort((a,b) => a.temp - b.temp);
    const min = temp[0], max = temp.at(-1);
    const getal = n => n < 0 ? 'min ' + Math.abs(n) : String(n);
    const graden = n => getal(n) + (Math.abs(n) === 1 ? ' graad' : ' graden');
    const bereik = max.temp - min.temp >= 2
      ? graden(min.temp) + ' ' + plaats(min) + ' en ' + graden(max.temp) + ' ' + plaats(max)
      : min.temp === max.temp ? 'rond ' + graden(min.temp) : getal(min.temp) + ' tot ' + graden(max.temp);
    const t = max.temp - min.temp >= 2 ? (frame.nacht ? 'De minima liggen tussen ' : 'De maxima liggen tussen ') : frame.nacht ? 'Het koelt af tot ' : frame.frame === 'morgen' ? 'In de middag wordt het ' : 'Het wordt ';
    const sterk = Math.max(...rijen.map(r => r.bft));
    const kust = r => ['denhelder','vlissingen'].includes(r.id);
    const land = Math.max(...rijen.filter(r => !kust(r)).map(r => r.bft));
    const dir = rijen.map(r => r.richting).find(d => d && rijen.filter(r => r.richting === d).length >= 4);
    const kracht = ['zwak','zwak','zwak','matig','matig','vrij krachtig','krachtig','hard','stormachtig'];
    const wind = sterk <= 2 ? 'Er staat weinig wind.' :
      'De ' + (dir ? windnamen[dir] + 'en' : '') + 'wind ' +
      (sterk > land && land <= 4 && sterk >= 5
        ? 'is landinwaarts ' + kracht[land] + ' en haalt aan zee windkracht ' + sterk
        : 'haalt plaatselijk windkracht ' + sterk) + '.';
    return lucht(frame, rijen) + ' ' + t + bereik + '. ' + wind;
  }
  K.dagdelen = dagdelen;
  K.bericht = bericht;
})(typeof module === 'object' ? require('./kern.js') : window.SocialKern);
