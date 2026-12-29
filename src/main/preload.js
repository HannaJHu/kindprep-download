// The only bridge between the windows and the main process. No API keys pass through here.
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (fn) => { const h = (_e, d) => fn(d); ipcRenderer.on(channel, h); return () => ipcRenderer.removeListener(channel, h); };

contextBridge.exposeInMainWorld('rm', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  setKey: (name, value) => ipcRenderer.invoke('key:set', name, value),
  removeKey: (name, undo = false) => ipcRenderer.invoke('key:remove', name, undo), // 1.0.17
  freeState: (look) => ipcRenderer.invoke('free:state', look), // free minutes
  freeRedeem: (code) => ipcRenderer.invoke('free:redeem', code),
  freeRemove: () => ipcRenderer.invoke('free:remove'),
  keyStatus: () => ipcRenderer.invoke('key:status'),
  keyHints: () => ipcRenderer.invoke('key:hints'),
  startCall: () => ipcRenderer.invoke('call:start'),
  stopCall: () => ipcRenderer.invoke('call:stop'),
  audio: (speaker, buf) => ipcRenderer.send('audio', speaker, buf),
  trigger: () => ipcRenderer.send('trigger'),
  expand: () => ipcRenderer.send('expand'),
  nextMatch: () => ipcRenderer.send('nextMatch'), // 0.8.9: the next saved answer for the same question
  shorter: () => ipcRenderer.send('shorter'),
  answerLine: (text) => ipcRenderer.send('answerLine', text), // 1.0.10: answer this transcript line
  regen: () => ipcRenderer.send('regen'), // 1.0.8: New answer, a completely different answer to the same question
  recap: () => ipcRenderer.send('recap'),
  openLink: (url) => ipcRenderer.send('link:open', url),
  dismiss: () => ipcRenderer.send('overlay:dismiss'),
  hideOverlay: () => ipcRenderer.send('overlay:hide'),
  // Captions and button windows: drag ('start' | 'end', kind 'move' | 'resize') and fit the window to the content.
  overlayDrag: (phase, kind) => ipcRenderer.send('overlay:drag', phase, kind),
  overlayFit: (size) => ipcRenderer.send('overlay:fit', size),
  onOverlayLive: on('overlay:live'),
  // Timings only (step names and numbers), for perf.log.
  perf: (event, data) => ipcRenderer.send('perf:log', event, data),
  findOldWork: (ifEmpty = false) => ipcRenderer.invoke('restore:find', ifEmpty), // 1.0.22
  pickOldWork: () => ipcRenderer.invoke('restore:pick'),
  useOldWork: (dir) => ipcRenderer.invoke('restore:use', dir),
  cloud: { // Save my work online
    state: () => ipcRenderer.invoke('cloud:state'), signIn: () => ipcRenderer.invoke('cloud:signin'), cancel: () => ipcRenderer.invoke('cloud:cancel'), save: () => ipcRenderer.invoke('cloud:save'),
    copies: () => ipcRenderer.invoke('cloud:copies'), use: (id) => ipcRenderer.invoke('cloud:use', id), signOut: () => ipcRenderer.invoke('cloud:signout'), deleteCopy: () => ipcRenderer.invoke('cloud:delete'),
  },
  oldWorkResult: () => ipcRenderer.invoke('restore:result'),
  deleteAllData: () => ipcRenderer.invoke('data:wipe'), // 1.0.17
  dataState: () => ipcRenderer.invoke('data:state'),
  dataSet: (asked, choices) => ipcRenderer.invoke('data:set', asked, choices),
  shareStats: (said, copy) => ipcRenderer.invoke('share:stats', said, copy), // the text to share; copy: also put it on the clipboard
  copyDiagnostics: () => ipcRenderer.invoke('diag:copy'),
  spending: () => ipcRenderer.invoke('spending:summary'),
  aiPlans: () => ipcRenderer.invoke('ai:plans'),
  setAiPlan: (plan) => ipcRenderer.invoke('ai:plan', plan),
  callsList: () => ipcRenderer.invoke('calls:list'),
  callGet: (id) => ipcRenderer.invoke('calls:get', id),
  callRename: (id, title) => ipcRenderer.invoke('calls:rename', id, title),
  callDelete: (id) => ipcRenderer.invoke('calls:delete', id), // 1.0.17
  callSpeakers: (id) => ipcRenderer.invoke('calls:speakers', id),
  callAnalyze: (id) => ipcRenderer.invoke('calls:analyze', id),
  callOutcome: (id, outcome, stage) => ipcRenderer.invoke('calls:outcome', id, outcome, stage),
  callTally: () => ipcRenderer.invoke('calls:tally'),
  callsPast: () => ipcRenderer.invoke('calls:past'), // 1.0.14: Past interviews, one row per interview with its result
  callTag: (id, kind) => ipcRenderer.invoke('calls:tag', id, kind),
  callReport: (id) => ipcRenderer.invoke('calls:report', id), // write the report again after the AI was busy
  callPdf: (id) => ipcRenderer.invoke('calls:pdf', id),
  callAsk: (question) => ipcRenderer.invoke('calls:ask', question), // 0.9: Ask your calls (only the best snippets go to the AI)
  preflight: () => ipcRenderer.invoke('preflight:run'), // 0.9: Check my setup (Deepgram, AI key, answer key, captions)
  onCallAnalyzed: (fn) => ipcRenderer.on('callAnalyzed', (_e, d) => fn(d)),
  listKnowledge: () => ipcRenderer.invoke('knowledge:list'),
  addKnowledge: () => ipcRenderer.invoke('knowledge:add'),
  removeKnowledge: (name) => ipcRenderer.invoke('knowledge:remove', name),
  modelStatus: () => ipcRenderer.invoke('model:status'),
  downloadModel: () => ipcRenderer.invoke('model:download'),
  aiCatalog: () => ipcRenderer.invoke('ai:catalog'),
  statsSummary: () => ipcRenderer.invoke('stats:summary'),
  iv: {
    state: () => ipcRenderer.invoke('iv:state'),
    save: (iv) => ipcRenderer.invoke('iv:save', iv),
    remove: (id) => ipcRenderer.invoke('iv:delete', id),
    setActive: (id) => ipcRenderer.invoke('iv:active', id),
    setLive: (id, kind) => ipcRenderer.invoke('iv:live', id, kind), // kind (0.8.9): 'real' | 'practice'
    setBank: (id) => ipcRenderer.invoke('iv:bank', id),
    pdf: (ivId) => ipcRenderer.invoke('iv:pdf', ivId),
    outcome: (ivId, outcome, nextStage) => ipcRenderer.invoke('iv:outcome', ivId, outcome, nextStage),
    askThem: (ivId) => ipcRenderer.invoke('iv:askThem', ivId),
    calendar: (ivId, kind) => ipcRenderer.invoke('iv:calendar', ivId, kind),
    addQuestions: (ivId, text) => ipcRenderer.invoke('iv:addQuestions', ivId, text),
    importFile: (ivId) => ipcRenderer.invoke('iv:importFile', ivId), // a PDF, .md or .txt of questions, answers and follow-ups
    addPicture: (ivId, qId, image) => ipcRenderer.invoke('iv:addPicture', ivId, qId, image), // no image: pick a file
    removePicture: (ivId, qId, file) => ipcRenderer.invoke('iv:removePicture', ivId, qId, file),
    removeQuestion: (ivId, qId) => ipcRenderer.invoke('iv:removeQuestion', ivId, qId),
    restoreQuestions: (ivId, items) => ipcRenderer.invoke('iv:restoreQuestions', ivId, items),
    removePictureQuestions: (ivId, file) => ipcRenderer.invoke('iv:removePictureQuestions', ivId, file),
    guess: (ivId) => ipcRenderer.invoke('iv:guess', ivId),
    draftStories: () => ipcRenderer.invoke('iv:draftStories'),
    saveStory: (s) => ipcRenderer.invoke('iv:saveStory', s),
    deleteStory: (id) => ipcRenderer.invoke('iv:deleteStory', id),
    draftAnswer: (ivId, qId, model) => ipcRenderer.invoke('iv:draftAnswer', ivId, qId, model),
    writers: () => ipcRenderer.invoke('iv:writers'),
    keep: (ivId, qId, answer) => ipcRenderer.invoke('iv:keep', ivId, qId, answer),
    editDraft: (ivId, qId, fields) => ipcRenderer.invoke('iv:editDraft', ivId, qId, fields),
    dropDraft: (ivId, qId) => ipcRenderer.invoke('iv:dropDraft', ivId, qId),
    cues: (ivId, qId, full) => ipcRenderer.invoke('iv:cues', ivId, qId, full),
    grade: (ivId, qId, transcript, seconds, typed) => ipcRenderer.invoke('iv:grade', ivId, qId, transcript, seconds, typed),
    followUp: (ivId, text) => ipcRenderer.invoke('iv:followUp', ivId, text),
    drillAsk: (ivId, qId, opts) => ipcRenderer.invoke('iv:drillAsk', ivId, qId, opts), // 0.9.1: Follow-up drill
    keepFollowUp: (ivId, parentId, text, full) => ipcRenderer.invoke('iv:keepFollowUp', ivId, parentId, text, full),
    drill: (kind, ivId) => ipcRenderer.invoke('iv:drill', kind, ivId),
    points: (setId, qId) => ipcRenderer.invoke('iv:points', setId, qId),
    prepare: (ivId) => ipcRenderer.invoke('iv:prepare', ivId),
    brief: () => ipcRenderer.invoke('iv:brief'),
    // 1.0.10
    setPick: (id, kind, stage) => ipcRenderer.invoke('iv:live', id, kind, stage), // which interview and round this call is
    general: () => ipcRenderer.invoke('iv:general'), // makes the About me bank if there is none
    suggestGeneral: (ivId) => ipcRenderer.invoke('iv:suggestGeneral', ivId),
    moveToGeneral: (ivId, qIds) => ipcRenderer.invoke('iv:moveToGeneral', ivId, qIds),
    editQuestion: (ivId, qId, text) => ipcRenderer.invoke('iv:editQuestion', ivId, qId, text),
    consult: (ivId, qId, feedback, current) => ipcRenderer.invoke('iv:consult', ivId, qId, feedback, current),
  },
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateState: () => ipcRenderer.invoke('update:state'),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  testKeys: () => ipcRenderer.invoke('keys:test'),
  imagePickText: () => ipcRenderer.invoke('image:pickText'),
  attach: {
    list: (box) => ipcRenderer.invoke('attach:list', box),
    add: (box, file) => ipcRenderer.invoke('attach:add', box, file),
    pick: (box) => ipcRenderer.invoke('attach:pick', box),
    remove: (id) => ipcRenderer.invoke('attach:remove', id),
    bytes: (id) => ipcRenderer.invoke('attach:bytes', id),
  },
  imageText: (bytes, mime) => ipcRenderer.invoke('image:text', bytes, mime),
  photoPick: (slot) => ipcRenderer.invoke('photo:pick', slot),
  photoPaste: (slot) => ipcRenderer.invoke('photo:paste', slot),
  photoGet: (slot) => ipcRenderer.invoke('photo:get', slot),
  photoClear: (slot) => ipcRenderer.invoke('photo:clear', slot),
  codexStatus: () => ipcRenderer.invoke('codex:status'),
  codexLogin: () => ipcRenderer.invoke('codex:login'),
  codexTest: () => ipcRenderer.invoke('codex:test'),
  refreshModels: () => ipcRenderer.invoke('ai:refreshModels'),
  arenaRun: (q, models) => ipcRenderer.invoke('arena:run', q, models),
  arenaPick: (model) => ipcRenderer.invoke('arena:pick', model),
  onArena: on('arena'),
  voiceStart: () => ipcRenderer.invoke('voice:start'),
  voiceStop: () => ipcRenderer.invoke('voice:stop'),
  draftFacts: () => ipcRenderer.invoke('facts:draft'),
  onVoice: on('voice'),
  onPrep: on('prep'),
  lib: {
    catalog: () => ipcRenderer.invoke('lib:catalog'),
    importExport: (kind) => ipcRenderer.invoke('lib:importExport', kind),
    addFolder: (kind) => ipcRenderer.invoke('lib:addFolder', kind),
    removeFolder: (p) => ipcRenderer.invoke('lib:removeFolder', p),
    savePack: (pack) => ipcRenderer.invoke('lib:savePack', pack),
    deletePack: (id) => ipcRenderer.invoke('lib:deletePack', id),
    setActive: (id) => ipcRenderer.invoke('lib:setActive', id),
    test: (q) => ipcRenderer.invoke('lib:test', q),
  },
  onAnswer: on('answer'),
  onHeard: on('heard'),
  onNudge: on('nudge'),
  onTranscript: on('transcript'),
  onStats: on('stats'),
  onStatus: on('status'),
  onSettings: on('settings'),
  // Diagram practice and Screen help. Pictures go to the AI only when you click.
  vision: {
    pickImage: () => ipcRenderer.invoke('vision:pickImage'),
    diagram: (ivId, image, note, asked) => ipcRenderer.invoke('vision:diagram', ivId, image, note, asked), // asked: so More asks about other things
    canSee: () => ipcRenderer.invoke('vision:canSee'),
    keyFree: () => ipcRenderer.invoke('vision:keyFree'),
    diagramStop: () => ipcRenderer.invoke('vision:diagramStop'),
    unsaveQuestions: (ivId, ids) => ipcRenderer.invoke('vision:unsaveQuestions', ivId, ids),
    picture: (file) => ipcRenderer.invoke('vision:picture', file),
    saveQuestions: (ivId, image, questions, parentId, afterId) => ipcRenderer.invoke('vision:saveQuestions', ivId, image, questions, parentId, afterId),
    screenGo: (ivId, question, mode) => ipcRenderer.invoke('vision:screenGo', ivId, question, mode),
    screenAuto: (ivId) => ipcRenderer.invoke('vision:screenAuto', ivId),
    screenChanged: (reset) => ipcRenderer.invoke('vision:screenChanged', reset),
    screenStop: () => ipcRenderer.invoke('vision:screenStop'),
    setQuestion: (q) => ipcRenderer.send('vision:setQuestion', String(q || '')),
    screenCall: () => ipcRenderer.invoke('vision:screenCall'), // 1.0.5: Answer about screen during a call (their last question)
    grab: () => ipcRenderer.invoke('vision:grab'), // 1.0.5: one screenshot for practice, with Kindprep stepped aside
  },
  onScreenHelp: on('screenhelp'),
  onReport: on('report'),
  onCapture: on('capture'),
});
