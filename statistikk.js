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

const apiUrl =
  "https://data.ssb.no/api/pxwebapi/v2/tables/04317/data?lang=no&outputFormat=json-stat2";

// Én spørring henter alle grunnkretsene for alle seks årene.
// Personer1 er koden for statistikkvariabelen «Personer».
const sporring = {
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
};

// Finn plasseringen til en kode i en av dimensjonene.
function finnIndeks(dimensjon, kode) {
  const indeks = dimensjon.category.index;

  return Array.isArray(indeks)
    ? indeks.indexOf(kode)
    : indeks[kode];
}

// Finn folketallet for én grunnkrets og ett år.
// Metadataene brukes til å finne riktig tall i JSON-stat2-svaret.
function lesFolketall(data, grunnkrets, aar) {
  const valg = {
    Grunnkretser: grunnkrets,
    Tid: aar,
    ContentsCode: "Personer1"
  };

  let posisjon = 0;

  data.id.forEach((id, i) => {
    const indeks = finnIndeks(data.dimension[id], valg[id]);

    if (
      !Number.isInteger(indeks) ||
      indeks < 0 ||
      indeks >= data.size[i]
    ) {
      throw new Error(`Finner ikke ${valg[id]} i ${id}.`);
    }

    posisjon = posisjon * data.size[i] + indeks;
  });

  const tall = data.value[posisjon];

  if (!Number.isFinite(tall)) {
    throw new Error(
      `Mangler folketall for grunnkrets ${grunnkrets} i ${aar}.`
    );
  }

  return tall;
}

// Summer grunnkretsene separat for hvert område og hvert år.
function summerOmrader(data) {
  return Object.entries(omrader).map(([navn, koder]) => ({
    navn,
    tall: ar.map(aar =>
      koder.reduce(
        (sum, kode) => sum + lesFolketall(data, kode, aar),
        0
      )
    )
  }));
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

// Vis hvilke grunnkretser hvert område består av.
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

// Fyll hovedtabellen med første og siste år.
// Fyll også den utfellbare tabellen med alle årene.
function visTabeller(serier) {
  const tabell = document.getElementById("folketall");

  tabell.querySelector("tbody").innerHTML = serier.map(
    ({ navn, tall }) => `
      <tr>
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
      <tr>
        <th scope="row">${navn}</th>
        ${tall.map(verdi =>
          `<td>${formater(verdi)}</td>`
        ).join("")}
      </tr>
    `).join("");

  document.getElementById("alle-tall").hidden = false;
}

// Tegn én linje for hver delbydel med Chart.js.
function visDiagram(serier) {
  const diagramStatus =
    document.getElementById("diagram-status");

  if (typeof Chart === "undefined") {
    diagramStatus.textContent =
      "Diagrammet kunne ikke lastes. " +
      "Alle tallene finnes i tabellen nedenfor.";
    return;
  }

  // Ulike farger, linjemønstre og punkttyper.
  const stiler = [
    { farge: "#195a7d", strek: [], punkt: "circle" },
    { farge: "#a44a17", strek: [7, 4], punkt: "rect" },
    { farge: "#72509b", strek: [2, 4], punkt: "triangle" }
  ];

  const ramme = document.getElementById("diagram-ramme");
  ramme.hidden = false;

  try {
    new Chart(document.getElementById("befolkning-diagram"), {
      type: "line",

      data: {
        labels: ar,

        datasets: serier.map(({ navn, tall }, i) => ({
          label: navn,
          data: tilIndeks(tall),
          borderColor: stiler[i].farge,
          backgroundColor: stiler[i].farge,
          borderDash: stiler[i].strek,
          pointStyle: stiler[i].punkt,
          pointRadius: 4,
          pointHoverRadius: 6,
          borderWidth: 2,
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
      "Alle tallene finnes i tabellen nedenfor.";
    console.error(feil);
  }
}

// Hent data fra SSB og vis resultatene.
async function hentStatistikk() {
  const status =
    document.getElementById("statistikk-status");

  const ventemelding = setTimeout(() => {
    status.textContent = "Venter fortsatt på svar fra SSB …";
  }, 10000);

  try {
    const svar = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(sporring),
      signal: AbortSignal.timeout(60000)
    });

    if (!svar.ok) {
      throw new Error(`SSB svarte med HTTP ${svar.status}.`);
    }

    const data = await svar.json();
    const serier = summerOmrader(data);

    visTabeller(serier);
    visGrunnkretser(data);
    status.textContent = "Tallene er hentet fra SSB.";
    visDiagram(serier);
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
