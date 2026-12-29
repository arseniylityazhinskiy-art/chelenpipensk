const tabs = document.querySelectorAll("nav button");
const profiles = document.querySelectorAll("#detail section");

let collectionScroll = 0;
function show(view) {
  const collection = document.getElementById("collection");
  if (!collection.hidden) {
    collectionScroll = view === "collection" ? 0 : window.scrollY;
  }
  for (const tab of tabs) {
    const id = tab.getAttribute("aria-controls");
    document.getElementById(id).hidden = id !== view;
    tab.setAttribute("aria-pressed", String(id === view));
  }
  window.scrollTo(0, view === "collection" ? collectionScroll : 0);
  // Test values never carry over into the collection or arena.
  if (view !== "detail") {
    document.querySelector('.toggle[aria-pressed="true"]')?.click();
  }
}

for (const tab of tabs) {
  tab.onclick = () => show(tab.getAttribute("aria-controls"));
}

for (const card of document.querySelectorAll(".grid button")) {
  card.onclick = () => {
    for (const profile of profiles) profile.hidden = profile.id !== card.dataset.id;
    show("detail");
    document.querySelector('[aria-controls="detail"]').focus();
  };
}

for (const profile of profiles) {
  const toggle = profile.querySelector(".toggle");
  const fields = [...profile.querySelectorAll("[data-test]")].map(element => ({
    element, original: element.textContent,
  }));
  toggle.onclick = () => {
    const test = toggle.getAttribute("aria-pressed") !== "true";
    toggle.setAttribute("aria-pressed", String(test));
    for (const {element, original} of fields) {
      element.textContent = test ? element.dataset.test : original;
    }
    profile.querySelector("output").textContent =
      "HP " + profile.querySelector(".stats strong").textContent + ". " +
      profile.querySelector(".effects").innerText;
  };
}

const filters = document.querySelectorAll("[data-filter]");
for (const filter of filters) {
  filter.onclick = () => {
    const selected = filter.dataset.filter;
    for (const button of filters) {
      button.setAttribute("aria-pressed", String(button === filter));
    }
    collectionScroll = 0;
    for (const group of document.querySelectorAll("[data-character]")) {
      group.hidden = Boolean(selected && selected !== group.dataset.character);
    }
    document.getElementById("count").textContent =
      document.querySelectorAll("[data-character]:not([hidden]) .card").length;
  };
}

const pair = document.querySelector("#pair");
function showTeams() {
  const selected = pair.value.split(" ");
  if (participant.value && selected[1] === participant.value) selected.reverse();
  for (const team of document.querySelectorAll("[data-team]")) {
    team.hidden = !selected.includes(team.dataset.team);
  }
  // Keep the chosen participant on top regardless of catalog order.
  const arena = document.getElementById("arena");
  for (const id of selected) {
    arena.append(document.querySelector(`[data-team="${CSS.escape(id)}"]`));
  }
}
const participant = document.querySelector("#participant");
const pairLabel = document.querySelector('label[for="pair"]');
const names = new Map([...participant.options].map(option => [option.value, option.text]));
const allPairs = [...pair.options].map(option => ({
  value: option.value, label: option.text, ids: option.value.split(" "),
}));
function filterPairs() {
  const previous = pair.value;
  const chosen = participant.value;
  pairLabel.textContent = chosen ? "Второй персонаж" : "Пара на арене";
  const options = allPairs
    .filter(({ids}) => !chosen || ids.includes(chosen))
    .map(({value, label, ids}) => {
      const other = ids.find(id => id !== chosen);
      return new Option(chosen ? names.get(other) : label, value);
    });
  pair.replaceChildren(...options);
  pair.value = options.some(option => option.value === previous) ? previous : options[0].value;
  showTeams();
}
participant.addEventListener("change", filterPairs);
pair.addEventListener("change", showTeams);
filterPairs();
