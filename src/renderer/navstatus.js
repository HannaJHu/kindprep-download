// Shared readiness checks for the Home checklist and sidebar dots.
(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NavStatus = api;
})(typeof window === 'undefined' ? null : window, function createNavStatus() {
  const keyName = { claude: 'anthropic', openai: 'openai', gemini: 'gemini', groq: 'groq' };

  function readiness(settings, keys, catalog, keysLoaded = true, modelReady = true) { // modelReady: the free speech model is really on this laptop
    if (!settings || !keysLoaded || !catalog || !Object.keys(catalog).length) return null;
    const providerOf = (model) => {
      for (const [provider, entry] of Object.entries(catalog)) {
        if (entry.models && entry.models.includes(model)) return provider;
      }
      return 'claude';
    };
    const ai = [settings.fastModel, settings.smartModel].every((model) => {
      if (model === 'codex') return Boolean(catalog.codex);
      return Boolean(keys[keyName[providerOf(model)]]);
    });
    const speech = settings.sttEngine !== 'deepgram' ? modelReady : Boolean(keys.deepgram);
    return {
      ai,
      speech,
      settings: ai && speech,
      facts: (settings.factSheet || '').trim().length >= 200,
      voice: (settings.voiceSamples || []).length >= 3,
    };
  }

  // A dot shows only when something needs doing (amber). Done or fine shows no dot at all.
  function paint(element, ready, label, readyText, todoText) {
    const message = `${label}: ${ready ? readyText : todoText}`;
    element.className = `dot ${ready ? 'ok' : 'todo'}`;
    element.title = ready ? '' : `To do. ${message}`;
    if (ready) { element.removeAttribute('role'); element.removeAttribute('aria-label'); } else { element.setAttribute('role', 'img'); element.setAttribute('aria-label', `To do. ${message}`); }
    element.hidden = ready;
  }

  return { readiness, paint };
});
