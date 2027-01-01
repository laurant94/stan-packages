// Mocked merchant backend for the demo: intercepts fetch() calls to /api/credit/*. No real API, no key.
// In production these three endpoints live on YOUR server and call the IMF through the server SDK.
(function () {
  var offer = {
    produit: { code: 'ACHAT-EN-LIGNE', nom: 'Crédit achat en ligne' }, duree_mois: 6, nombre_echeances: 6, periodicite: null,
    taux_annuel: 12, teg: 12.84, plafond_usure: null, conforme_usure: true, montant_commande: 300000, apport: 30000, taux_apport: 10,
    montant_finance: 270000, frais: 0, interets: 9540, cout_total: 9540, montant_total_du: 279540, montant_total_achat: 309540,
    echeance_moyenne: 46590, livraison: 'immediate',
    echeancier: [
      { numero: 1, date: '2027-02-01', capital: 43890, interets: 2700, montant: 46590 },
      { numero: 2, date: '2027-03-01', capital: 44325, interets: 2265, montant: 46590 },
      { numero: 3, date: '2027-04-01', capital: 44770, interets: 1820, montant: 46590 },
      { numero: 4, date: '2027-05-01', capital: 45220, interets: 1370, montant: 46590 },
      { numero: 5, date: '2027-06-01', capital: 45670, interets: 920, montant: 46590 },
      { numero: 6, date: '2027-07-01', capital: 46125, interets: 465, montant: 46590 }
    ]
  };
  // Other durations: illustrative values derived for the demo only.
  var offer3 = JSON.parse(JSON.stringify(offer));
  offer3.duree_mois = 3; offer3.nombre_echeances = 3; offer3.teg = 12.68; offer3.interets = 5400; offer3.cout_total = 5400;
  offer3.montant_total_du = 275400; offer3.montant_total_achat = 305400; offer3.echeance_moyenne = 91800;
  offer3.echeancier = [
    { numero: 1, date: '2027-02-01', capital: 89100, interets: 2700, montant: 91800 },
    { numero: 2, date: '2027-03-01', capital: 89991, interets: 1809, montant: 91800 },
    { numero: 3, date: '2027-04-01', capital: 90909, interets: 891, montant: 91800 }
  ];
  var offer12 = JSON.parse(JSON.stringify(offer));
  offer12.duree_mois = 12; offer12.nombre_echeances = 12; offer12.teg = 12.68; offer12.interets = 17880; offer12.cout_total = 17880;
  offer12.montant_total_du = 287880; offer12.montant_total_achat = 317880; offer12.echeance_moyenne = 23990;
  offer12.echeancier = Array.from({ length: 12 }, function (_, i) {
    var m = String(((i + 1) % 12) + 1).padStart(2, '0');
    return { numero: i + 1, date: (i < 11 ? '2027-' : '2028-') + m + '-01', capital: 21290 + i * 215, interets: 2700 - i * 215, montant: 23990 };
  });

  var id = '9b1c2f7e-3a41-4c55-9d0e-6f2a1b3c4d5e';
  var statuses = ['en_attente_client', 'en_attente_client', 'accord_client', 'livraison_autorisee'];
  var realFetch = window.fetch.bind(window);
  function json(body) { return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })); }

  window.fetch = function (url, init) {
    var u = String(url);
    if (u === '/api/credit/offers') {
      return new Promise(function (r) { setTimeout(r, 400); }).then(function () {
        return json({ offres: [offer3, offer, offer12], exclues: [], bac_a_sable: false, canaux: ['application', 'page'] });
      });
    }
    if (u === '/api/credit/requests') {
      var expire = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      return json({
        id: id, statut: 'en_attente_client', bac_a_sable: false, expire_le: expire,
        liens: {
          page: 'https://sig.imf.example/achat-en-ligne/' + id + '?jeton=DEMO-TOKEN-NOT-A-SECRET-00000000000000000000000',
          application: 'client://achats/3b0e6a52-0000-4000-8000-000000000000%3A7/' + id + '?jeton=DEMO-TOKEN-NOT-A-SECRET-00000000000000000000000'
        }
      });
    }
    if (u.indexOf('/api/credit/requests/') === 0) {
      var statut = statuses.length > 1 ? statuses.shift() : statuses[0];
      return json({ id: id, statut: statut, livraison: { autorisee: statut === 'livraison_autorisee' } });
    }
    return realFetch(url, init);
  };
})();
