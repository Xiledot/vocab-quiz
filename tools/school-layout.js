// Runs inside the packaged workbook. Keep the original controls and their handlers.
(() => {
  const byId = id => document.getElementById(id);
  const bar = byId("studio-header").firstElementChild;
  const [navigation, views, actions] = bar.children;
  const [home, tracks, steps] = navigation.children;
  const tools = document.createElement("details");
  tools.className = "study-tools";
  tools.innerHTML = "<summary>도구</summary><div></div>";
  tools.lastElementChild.append(views, actions);
  tracks.className = "study-tracks";
  steps.className = "study-steps";
  steps.querySelector("span")?.remove();
  bar.className = "study-nav";
  const clock = document.createElement("time");
  clock.id = "study-time";
  clock.className = "hidden";
  bar.append(home, clock, tracks, tools, steps);
  navigation.hidden = true;
  home.textContent = "학습 선택";
  byId("track-original").textContent = "원문";
  byId("track-variant").textContent = "변형";
  const names = ["지문", "해석", "내용", "어법", "서술형", "문제풀이"];
  [...steps.children].forEach((button, index) => {
    button.setAttribute("aria-label", button.textContent.trim());
    button.textContent = names[index];
  });
  [...views.children].forEach((button, i) => {
    button.textContent = ["나란히", "패드", "모바일"][i];
  });
  document.addEventListener("click", e => {
    if (!tools.contains(e.target) || e.target.closest("button")) tools.open = false;
    if (e.target.closest(".study-steps, .study-tracks, #tab-home")) window.scrollTo(0, 0);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && tools.open) {
      tools.open = false;
      tools.firstElementChild.focus();
    }
  });
})();
