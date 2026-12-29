const tabs = document.querySelectorAll("nav button");
const profiles = document.querySelectorAll("#detail section");

function show(view) {
  for (const tab of tabs) {
    const id = tab.getAttribute("aria-controls");
    document.getElementById(id).hidden = id !== view;
    tab.setAttribute("aria-pressed", String(id === view));
  }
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
    window.scrollTo(0, 0);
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
    for (const group of document.querySelectorAll("[data-character]")) {
      group.hidden = Boolean(selected && selected !== group.dataset.character);
    }
  };
}

const pair = document.querySelector("#pair");
function showTeams() {
  const selected = pair.value.split(" ");
  for (const team of document.querySelectorAll("[data-team]")) {
    team.hidden = !selected.includes(team.dataset.team);
  }
}
pair.addEventListener("change", showTeams);
showTeams();
