// Navnet på Oslo-raden. Endres bare her.
const osloNavn = "Oslo totalt";

// Årene vi vil sammenligne.
const ar = ["2021", "2022", "2023", "2024", "2025", "2026"];

// Grunnkretsene i Oslo kommunes offisielle delbydeler
// (2017-inndeling): 906 Ulven, 902 Linderud og 208 Løren.
const omrader = {
  Ulven: [
    "03014107", "03014108", "03014209", "03014307"
  ],
  Linderud: [
    "03014109", "03014111", "03014119", "03014125", "03014126"
  ],
  "Løren": [
    "03014308", "03014309", "03014306",
    "03014311", "03014310", "03014312"
  ]
};

// Okabe–Ito-farger, som kan skilles ved fargeblindhet.
// Oslo vises i grått som referanselinje.
const stiler = {
  Ulven: { farge: "#0072B2", strek: [], punkt: "circle" },
  Linderud: { farge: "#D55E00", strek: [7, 4], punkt: "rect" },
  "Løren": { farge: "#009E73", strek: [2, 4], punkt: "triangle" },
  [osloNavn]: { farge: "#555555", strek: [4, 4], punkt: "rectRot" }
};

// Omtrentlig midtpunkt i hver delbydel, brukt til markørene i kartet.
const midtpunkter = {
  Ulven: [59.9285, 10.8120],
  Linderud: [59.9390, 10.8380],
  "Løren": [59.9300, 10.7930]
};

const apiBase = "https://data.ssb.no/api/pxwebapi/v2/tables";

// Tabell 04317 hentes med POST fordi utvalget er stort.
// Personer1 er koden for statistikkvariabelen «Personer».
const grunnkretsTabell = {
  nummer: "04317",
  metode: "POST",
  url: `${apiBase}/04317/data?lang=no&outputFormat=json-stat2`,
  sporring: {
    selection: [
      {
        variableCode: "ContentsCode",
        valueCodes: ["Personer1"]
      },
      {
        variableCode: "Tid",
        valueCodes: ar
      },
      {
        variableCode: "Grunnkretser",
        valueCodes: Object.values(omrader).flat(),
        codelist: "agg_GrkretsNy"
      }
    ]
  },
  // Samme utvalg som en GET-lenke, slik at spørringen kan åpnes
  // i nettleseren og gi CSV.
  lenke:
    `${apiBase}/04317/data?lang=no&outputFormat=csv` +
    "&valueCodes[ContentsCode]=Personer1" +
    `&valueCodes[Tid]=${ar.join(",")}` +
    `&valueCodes[Grunnkretser]=${Object.values(omrader).flat().join(",")}` +
    "&codelist[Grunnkretser]=agg_GrkretsNy"
};

// Tabell 07459 hentes med GET fordi utvalget er lite.
// Kjønn og alder er utelatt, og da summerer API-et over dem.
const osloTabell = {
  nummer: "07459",
  metode: "GET",
  url:
    `${apiBase}/07459/data?lang=no&outputFormat=json-stat2` +
    "&valueCodes[Region]=0301" +
    "&valueCodes[ContentsCode]=Personer1" +
    `&valueCodes[Tid]=${ar.join(",")}`,
  lenke:
    `${apiBase}/07459/data?lang=no&outputFormat=csv` +
    "&valueCodes[Region]=0301" +
    "&valueCodes[ContentsCode]=Personer1" +
    `&valueCodes[Tid]=${ar.join(",")}`
};

// Finn plasseringen til en kode i en av dimensjonene.
function finnIndeks(dimensjon, kode) {
  const indeks = dimensjon.category.index;

  return Array.isArray(indeks)
    ? indeks.indexOf(kode)
    : indeks[kode];
}

// Les ett tall fra et JSON-stat2-svar.
// valg angir koden for hver dimensjon. Dimensjoner med bare
// én verdi trenger ikke å oppgis.
function lesVerdi(data, valg) {
  let posisjon = 0;

  data.id.forEach((id, i) => {
    const indeks = id in valg
      ? finnIndeks(data.dimension[id], valg[id])
      : (data.size[i] === 1 ? 0 : -1);

    if (
      !Number.isInteger(indeks) ||
      indeks < 0 ||
      indeks >= data.size[i]
    ) {
      throw new Error(`Finner ikke ${valg[id] ?? "en verdi"} i ${id}.`);
    }

    posisjon = posisjon * data.size[i] + indeks;
  });

  const tall = data.value[posisjon];

  if (!Number.isFinite(tall)) {
    throw new Error(
      `Mangler tall for ${Object.values(valg).join(", ")}.`
    );
  }

  return tall;
}

// Summer grunnkretsene separat for hver delbydel og hvert år.
function summerOmrader(data) {
  return Object.entries(omrader).map(([navn, koder]) => ({
    navn,
    tall: ar.map(aar =>
      koder.reduce(
        (sum, kode) => sum + lesVerdi(data, {
          Grunnkretser: kode,
          Tid: aar,
          ContentsCode: "Personer1"
        }),
        0
      )
    )
  }));
}

// Lag en tallrekke for hele Oslo.
function lesOslo(data) {
  return {
    navn: osloNavn,
    tall: ar.map(aar => lesVerdi(data, {
      Region: "0301",
      Tid: aar,
      ContentsCode: "Personer1"
    }))
  };
}

function formater(tall) {
  return tall.toLocaleString("nb-NO");
}

// Regn om en tallrekke til indeks der første år er 100.
function tilIndeks(tall) {
  return tall.map(verdi => (verdi / tall[0]) * 100);
}

// Vekst i prosent fra første til siste år, med fortegn.
function vekstTekst(tall) {
  const prosent = (tall[tall.length - 1] / tall[0] - 1) * 100;
  const avrundet = prosent.toLocaleString("nb-NO", {
    maximumFractionDigits: 0
  });

  return `${prosent > 0 ? "+" : ""}${avrundet} %`;
}

function formaterDato(tekst) {
  const dato = new Date(tekst);

  return Number.isNaN(dato.getTime())
    ? "ukjent"
    : dato.toLocaleDateString("nb-NO", {
        day: "numeric",
        month: "long",
        year: "numeric"
      });
}

// Hent én tabell fra SSB og returner JSON-stat2-svaret.
async function hentTabell(tabell) {
  const valg = tabell.metode === "POST"
    ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tabell.sporring)
      }
    : { method: "GET" };

  const svar = await fetch(tabell.url, {
    ...valg,
    signal: AbortSignal.timeout(60000)
  });

  if (!svar.ok) {
    throw new Error(
      `SSB svarte med HTTP ${svar.status} for tabell ${tabell.nummer}.`
    );
  }

  return svar.json();
}

// Vis hvilke grunnkretser hver delbydel består av.
// Navnene hentes fra metadataene i API-svaret.
function visGrunnkretser(data) {
  const navn = data.dimension.Grunnkretser.category.label;
  const liste = document.getElementById("grunnkretsliste");

  liste.innerHTML = Object.entries(omrader).map(
    ([omrade, koder]) => `
      <dt>${omrade}</dt>
      <dd>${koder.map(kode => navn[kode] ?? kode).join(", ")}</dd>
    `
  ).join("");

  liste.hidden = false;
}

// Vis tabellnummer, tittel, oppdateringsdato og spørring
// for hver tabell som er brukt. Alt hentes fra API-svaret.
function visDatagrunnlag(tabeller) {
  const tbody = document.querySelector("#datagrunnlag-tabell tbody");

  tbody.innerHTML = tabeller.map(({ tabell, data }) => `
    <tr>
      <th scope="row">
        <a href="https://www.ssb.no/statbank/table/${tabell.nummer}">
          ${tabell.nummer}
        </a>
      </th>
      <td>${data.label ?? ""}</td>
      <td>${formaterDato(data.updated)}</td>
      <td>${tabell.metode}</td>
      <td><a href="${tabell.lenke}">Last ned tabell ${tabell.nummer} som CSV</a></td>
    </tr>
  `).join("");

  document.getElementById("datagrunnlag-tabell").hidden = false;
}

// Fyll hovedtabellen med første og siste år.
// Fyll også den utfellbare tabellen med alle årene.
function visTabeller(serier) {
  const tabell = document.getElementById("folketall");

  tabell.querySelector("tbody").innerHTML = serier.map(
    ({ navn, tall }) => `
      <tr${navn === osloNavn ? ' class="sum"' : ""}>
        <th scope="row">${navn}</th>
        <td>${formater(tall[0])}</td>
        <td>${formater(tall[tall.length - 1])}</td>
        <td>${vekstTekst(tall)}</td>
      </tr>
    `
  ).join("");

  tabell.hidden = false;

  document.querySelector("#alle-folketall tbody").innerHTML =
    serier.map(({ navn, tall }) => `
      <tr${navn === osloNavn ? ' class="sum"' : ""}>
        <th scope="row">${navn}</th>
        ${tall.map(verdi =>
          `<td>${formater(verdi)}</td>`
        ).join("")}
      </tr>
    `).join("");

  document.getElementById("alle-tall").hidden = false;
}

// Tegn én linje for hver delbydel og én for Oslo med Chart.js.
function visDiagram(serier) {
  const diagramStatus =
    document.getElementById("diagram-status");

  if (typeof Chart === "undefined") {
    diagramStatus.textContent =
      "Diagrammet kunne ikke lastes. " +
      "Alle tallene finnes i tabellen ovenfor.";
    return;
  }

  // Ulike farger, linjemønstre og punkttyper.
  const ramme = document.getElementById("diagram-ramme");
  ramme.hidden = false;

  try {
    new Chart(document.getElementById("befolkning-diagram"), {
      type: "line",

      data: {
        labels: ar,

        datasets: serier.map(({ navn, tall }) => ({
          label: navn,
          data: tilIndeks(tall),
          borderColor: stiler[navn].farge,
          backgroundColor: stiler[navn].farge,
          borderDash: stiler[navn].strek,
          pointStyle: stiler[navn].punkt,
          pointRadius: 5,
          pointHoverRadius: 7,
          borderWidth: 3,
          tension: 0,
          fill: false
        }))
      },

      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        locale: "nb-NO",

        interaction: {
          mode: "index",
          intersect: false
        },

        plugins: {
          legend: {
            position: "bottom",
            labels: {
              usePointStyle: true
            }
          },

          tooltip: {
            callbacks: {
              label: kontekst => {
                const tall = serier[kontekst.datasetIndex].tall;

                return (
                  `${kontekst.dataset.label}: indeks ` +
                  `${kontekst.parsed.y.toLocaleString("nb-NO", {
                    maximumFractionDigits: 1
                  })} ` +
                  `(${formater(tall[kontekst.dataIndex])} innbyggere)`
                );
              }
            }
          }
        },

        scales: {
          x: {
            title: {
              display: true,
              text: "År (1. januar)"
            }
          },

          y: {
            suggestedMin: 90,
            title: {
              display: true,
              text: "Indeks (2021 = 100)"
            },
            ticks: {
              precision: 0
            }
          }
        }
      }
    });

    // En tekstlig beskrivelse supplerer diagrammet.
    const beskrivelser = serier.map(({ navn, tall }) =>
      `${navn} endret folketallet med ${vekstTekst(tall)} ` +
      "fra 2021 til 2026"
    );

    diagramStatus.textContent =
      beskrivelser.join(". ") + ".";
  } catch (feil) {
    ramme.hidden = true;
    diagramStatus.textContent =
      "Diagrammet kunne ikke tegnes. " +
      "Alle tallene finnes i tabellen ovenfor.";
    console.error(feil);
  }
}

// Hent grunnkretsene i kartutsnittet fra Kartverkets WFS.
// Svaret er GML, og koordinatene kommer som «bredde lengde».
async function hentGrunnkretsflater() {
  const url =
    "https://wfs.geonorge.no/skwms1/wfs.grunnkretser" +
    "?service=WFS&version=2.0.0&request=GetFeature" +
    "&typeNames=app:Grunnkrets" +
    "&srsName=urn:ogc:def:crs:EPSG::4326" +
    "&bbox=59.910,10.760,59.955,10.870,urn:ogc:def:crs:EPSG::4326";

  const svar = await fetch(url, { signal: AbortSignal.timeout(30000) });

  if (!svar.ok) {
    throw new Error(`Kartverket svarte med HTTP ${svar.status}.`);
  }

  const xml = new DOMParser().parseFromString(
    await svar.text(),
    "application/xml"
  );

  const tilPunkter = posList => {
    const tall = posList.textContent.trim().split(/\s+/).map(Number);
    const punkter = [];

    for (let i = 0; i < tall.length; i += 2) {
      punkter.push([tall[i], tall[i + 1]]);
    }

    return punkter;
  };

  return [...xml.getElementsByTagNameNS("*", "Grunnkrets")].map(krets => ({
    kode: krets.getElementsByTagNameNS("*", "grunnkretsnummer")[0]
      ?.textContent,
    navn: krets.getElementsByTagNameNS("*", "grunnkretsnavn")[0]
      ?.textContent,
    // Hver flate har en ytre ring og eventuelle hull.
    flater: [...krets.getElementsByTagNameNS("*", "Polygon")].map(
      polygon => [...polygon.getElementsByTagNameNS("*", "posList")]
        .map(tilPunkter)
    )
  }));
}

// Fargelegg grunnkretsene som hører til hver delbydel.
async function visDelbydelsflater(kart) {
  const kartStatus = document.getElementById("kart-status");

  // Slå opp hvilken delbydel hver grunnkrets hører til.
  const delbydelFor = {};
  Object.entries(omrader).forEach(([navn, koder]) =>
    koder.forEach(kode => { delbydelFor[kode] = navn; })
  );

  try {
    const kretser = await hentGrunnkretsflater();
    const valgte = kretser.filter(({ kode }) => kode in delbydelFor);

    if (valgte.length === 0) {
      throw new Error("Fant ingen av grunnkretsene i svaret.");
    }

    valgte.forEach(({ kode, navn, flater }) => {
      const delbydel = delbydelFor[kode];

      L.polygon(flater, {
        color: stiler[delbydel].farge,
        weight: 2,
        fillColor: stiler[delbydel].farge,
        fillOpacity: 0.3
      })
        .bindTooltip(`${navn} (${delbydel})`)
        .addTo(kart)
        .bringToBack();
    });

    kartStatus.textContent =
      "Kartet viser grunnkretsene i hver delbydel i samme farge " +
      "som i diagrammet, med vekst fra 2021 til 2026.";
  } catch (feil) {
    kartStatus.textContent =
      "Delbydelene kunne ikke fargelegges. Kartet viser " +
      "grunnkretsgrensene og omtrentlig plassering av delbydelene.";
    console.error(feil);
  }
}

// Tegn et kart med grunnkretsgrensene fra Kartverket,
// fargede delbydeler og én markør for hver delbydel.
function visKart(serier) {
  const kartStatus = document.getElementById("kart-status");

  if (typeof L === "undefined") {
    kartStatus.textContent = "Kartet kunne ikke lastes.";
    return;
  }

  const kartElement = document.getElementById("kart");
  kartElement.hidden = false;

  const kart = L.map(kartElement, { scrollWheelZoom: false })
    .setView([59.932, 10.812], 14);

  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: "© OpenStreetMap-bidragsytere"
  }).addTo(kart);

  // Alle grunnkretsgrensene hentes som bilde fra Kartverkets WMS.
  L.tileLayer.wms("https://wms.geonorge.no/skwms1/wms.grunnkretser", {
    layers: "Grunnkretser",
    format: "image/png",
    transparent: true,
    version: "1.3.0",
    opacity: 0.5,
    attribution: "Grunnkretser © Kartverket og SSB"
  }).addTo(kart);

  serier
    .filter(({ navn }) => navn in midtpunkter)
    .forEach(({ navn, tall }) => {
      L.circleMarker(midtpunkter[navn], {
        radius: 10,
        color: "#ffffff",
        weight: 2,
        fillColor: stiler[navn].farge,
        fillOpacity: 1
      })
        .bindTooltip(`${navn} ${vekstTekst(tall)}`, {
          permanent: true,
          direction: "top",
          offset: [0, -10]
        })
        .addTo(kart);
    });

  kartStatus.textContent = "Henter grunnkretsene fra Kartverket …";
  visDelbydelsflater(kart);
}

// Hent begge tabellene fra SSB samtidig og vis resultatene.
async function hentStatistikk() {
  const status =
    document.getElementById("statistikk-status");

  const ventemelding = setTimeout(() => {
    status.textContent = "Venter fortsatt på svar fra SSB …";
  }, 10000);

  try {
    const [grunnkretsData, osloData] = await Promise.all([
      hentTabell(grunnkretsTabell),
      hentTabell(osloTabell)
    ]);

    const serier = [
      ...summerOmrader(grunnkretsData),
      lesOslo(osloData)
    ];

    visTabeller(serier);
    visGrunnkretser(grunnkretsData);
    visDatagrunnlag([
      { tabell: grunnkretsTabell, data: grunnkretsData },
      { tabell: osloTabell, data: osloData }
    ]);
    status.textContent = "Tallene er hentet fra SSB.";
    visDiagram(serier);
    visKart(serier);
  } catch (feil) {
    status.textContent = feil.name === "TimeoutError"
      ? "SSB brukte for lang tid på å svare. Last siden på nytt for å prøve igjen."
      : `Kunne ikke hente statistikken. ${feil.message}`;

    document.getElementById("diagram-status").textContent =
      "Diagrammet vises når tallene er hentet.";

    console.error(feil);
  } finally {
    clearTimeout(ventemelding);
  }
}

hentStatistikk();
