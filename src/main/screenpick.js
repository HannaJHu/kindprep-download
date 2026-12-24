// Which ONE screen Answer about screen (and Screen help) takes a picture of. No Electron here, so it can be tested.
//
// which (Settings, Answer keys and Screen help, "Which screen to look at"):
//   'button' (default): the screen the floating Answer about screen button is on, which is normally where the call is.
//            The key and the button in Kindprep keep their own rules (below).
//   'main':  the Windows main screen.
//   'other': a screen that is not the main one.
// from: 'float' (the floating button), 'key' (the Screen help key), 'button' (the button in Kindprep),
//       'grab' (a practice screenshot), 'auto' (Capture by itself).
//
// all: [{ id }], primaryId, mouseId: the screen the mouse is on, buttonId: the screen the floating button is on (or null),
// panelId: Kindprep's own screen when its window is showing (or null), mouseOnPanel: the mouse is over Kindprep's window,
// lastId: the screen of the last picture (Capture by itself keeps watching it).
// Returns a screen id.
const WHICH = ['button', 'main', 'other'];

function pickScreen({ all = [], primaryId, mouseId, buttonId = null, panelId = null, mouseOnPanel = false, lastId = null, which = 'button', from = 'key' } = {}) {
  const has = (id) => id !== null && id !== undefined && all.some((d) => String(d.id) === String(id));
  const mouse = has(mouseId) ? mouseId : has(primaryId) ? primaryId : all[0] && all[0].id;
  if (all.length < 2) return mouse;
  const w = WHICH.includes(which) ? which : 'button';
  if (w === 'main') return has(primaryId) ? primaryId : mouse;
  if (w === 'other') {
    // With 3 or more screens: the button's screen or the mouse's screen when it is not the main one, else the first other one.
    const notMain = (id) => has(id) && String(id) !== String(primaryId);
    if (notMain(buttonId)) return buttonId;
    if (notMain(mouseId)) return mouseId;
    const o = all.find((d) => String(d.id) !== String(primaryId)); return o ? o.id : mouse;
  }
  // Capture by itself keeps watching the screen of the last capture, so moving the mouse to Kindprep doesn't change it.
  if (from === 'auto' && has(lastId)) return lastId;
  let f = from;
  if (f === 'auto' || f === 'grab') f = 'button';
  // The key takes the screen the mouse is on, unless the mouse is on Kindprep itself: then the button's rule.
  if (f === 'key') { if (has(panelId) && mouseOnPanel) f = 'button'; else return mouse; }
  // The floating button: the screen it is on.
  if (f === 'float') return has(buttonId) ? buttonId : mouse;
  // The button in Kindprep: a screen Kindprep isn't on (the mouse is on Kindprep when you click, and the call is elsewhere).
  if (!has(panelId)) return mouse;
  if (String(mouse) !== String(panelId)) return mouse;
  const notMine = all.filter((d) => String(d.id) !== String(panelId));
  return (notMine.find((d) => String(d.id) === String(primaryId)) || notMine[0] || { id: mouse }).id;
}

// The picture size for one screen: its real pixels (size x scaling), with the long edge at most `maxEdge`.
// 1568 px is about what Claude reads without shrinking the picture again, big enough for small schematic labels.
function shotSize(display, maxEdge = 1568) {
  const sf = Number(display && display.scaleFactor) || 1;
  const w = Math.max(1, Math.round(((display && display.size && display.size.width) || 1) * sf));
  const h = Math.max(1, Math.round(((display && display.size && display.size.height) || 1) * sf));
  const k = Math.min(1, maxEdge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)), realWidth: w, realHeight: h };
}

module.exports = { pickScreen, shotSize, WHICH };
