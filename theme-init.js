(function () {
  var valid = ["midnight", "oled", "nordic", "forest", "he-slide", "light"];
  var colors = {
    midnight: "#1B1D22",
    oled: "#000000",
    nordic: "#162033",
    forest: "#141E1A",
    "he-slide": "#1F1D3A",
    light: "#FFFFFF"
  };
  var theme = "midnight";
  try {
    var saved = localStorage.getItem("quizforge_theme");
    if (saved && valid.indexOf(saved) !== -1) theme = saved;
  } catch (e) {}
  document.documentElement.dataset.theme = theme;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta && colors[theme]) meta.setAttribute("content", colors[theme]);
})();
