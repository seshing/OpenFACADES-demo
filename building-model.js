// Viewer code is imported only when a building with a model is opened.
let viewerModule;
function loadViewer() {
  if (!viewerModule) viewerModule = import('./preview-building-model.js?v=4').catch(error => { viewerModule = null; throw error; });
  return viewerModule;
}

export function mountBuildingModel(host, model, mapOptions = {}) {
  const modelPanel = document.createElement('section');
  modelPanel.className = 'building-model-panel';
  modelPanel.setAttribute('aria-label', 'Experimental AI reconstruction');
  const frame = document.createElement('div');
  frame.className = 'building-model-frame';
  const status = document.createElement('p');
  status.className = 'building-model-status';
  status.setAttribute('role', 'status');
  const footer = document.createElement('div');
  footer.className = 'building-model-footer';
  const label = document.createElement('span');
  label.textContent = 'Experimental AI reconstruction';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Reset';
  reset.disabled = true;
  const mapMessage = document.createElement('p');
  mapMessage.className = 'building-model-status';
  mapMessage.setAttribute('role', 'alert');
  mapMessage.hidden = true;
  const actions = document.createElement('div');
  actions.className = 'building-model-actions';
  actions.append(reset);
  if (mapOptions.toggleMap && model.mapPlacement) {
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'apply-model-to-map';
    const sync = () => {
      const applied = mapOptions.isApplied();
      apply.textContent = applied ? 'Remove from map' : 'Apply model to map';
      apply.setAttribute('aria-pressed', String(applied));
    };
    sync();
    apply.onclick = async () => {
      mapMessage.hidden = true;
      apply.disabled = true;
      apply.textContent = 'Loading…';
      try {
        await mapOptions.toggleMap();
      } catch (error) {
        console.warn('Map model:', error);
        mapMessage.textContent = 'Could not load map model. Try again.';
        mapMessage.hidden = false;
      } finally {
        if (host.isConnected) { sync(); apply.disabled = false; }
      }
    };
    actions.append(apply);
  }
  footer.append(label, actions);
  modelPanel.append(frame, status, footer, mapMessage);
  host.append(modelPanel);
  let viewer;
  let request = 0;
  let failed = false;
  reset.onclick = () => {
    if (failed) { showModel(); return; }
    if (!reset.disabled) viewer?.reset();
  };

  async function showModel() {
    const current = ++request;
    failed = false;
    reset.textContent = 'Reset';
    status.textContent = 'Loading…';
    status.hidden = false;
    reset.disabled = true;
    const poster = document.createElement('img');
    poster.className = 'building-model-poster';
    poster.src = model.poster;
    poster.alt = 'Preview of the experimental 3D building model';
    frame.replaceChildren(poster);
    const fail = () => {
      if (current !== request || !modelPanel.isConnected) return;
      failed = true;
      status.textContent = '3D model unavailable';
      status.hidden = false;
      reset.textContent = 'Retry';
      reset.disabled = false;
    };
    try {
      const module = await loadViewer();
      if (current !== request || !modelPanel.isConnected) return;
      viewer = await module.mountPreview(frame, model);
      if (current !== request || !modelPanel.isConnected) { viewer.dispose(); return; }
      status.hidden = true;
      reset.disabled = false;
    } catch (error) {
      console.warn('Building model viewer:', error);
      fail();
    }
  }
  showModel();
}
