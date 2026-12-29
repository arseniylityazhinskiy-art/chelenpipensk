const lab = document.querySelector(".lab");
const [collection, detail] = lab.querySelectorAll("nav button");
const openCard = lab.querySelector(".card button");
const toggle = lab.querySelector(".toggle");
const fields = [...lab.querySelectorAll("[data-test]")].map(element => ({
  element, original: element.textContent,
}));

function showMini(mini) {
  lab.dataset.mini = String(mini);
  collection.setAttribute("aria-pressed", String(mini));
  detail.setAttribute("aria-pressed", String(!mini));
  openCard.hidden = !mini;
}

collection.onclick = () => showMini(true);
detail.onclick = () => showMini(false);
openCard.onclick = () => {
  showMini(false);
  detail.focus();
};
toggle.onclick = () => {
  const test = toggle.getAttribute("aria-pressed") !== "true";
  toggle.setAttribute("aria-pressed", String(test));
  for (const {element, original} of fields) {
    element.textContent = test ? element.dataset.test : original;
  }
  lab.querySelector("output").textContent =
    "HP " + lab.querySelector(".stats strong").textContent + ". " +
    lab.querySelector(".effects span").textContent;
};
