// The text of the capture sign comes from the window's address (?t=...).
const t = new URLSearchParams(location.search).get('t');
if (t) document.getElementById('t').textContent = t.slice(0, 120);
