'use strict';
// Formularios HTML encima del canvas, para escribir texto (nombres de partida, cuenta).
// Un <dialog> modal con etiquetas reales; los datos se ponen siempre con textContent/value, nunca innerHTML.
// MD.form.open({ title, note, fields:[{ id, label, type, maxLength, autocomplete, value }], submitLabel,
//                onSubmit(values) -> Promise<string|null> })  ->  Promise<values|null>
//   onSubmit devuelve un texto de error (se muestra y el formulario sigue abierto) o null (se cierra).
(() => {
  let current = null; // { dialog, submit(), cancel() }

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    for (const child of children) if (child) node.append(child);
    return node;
  }

  function open({ title, note = '', fields = [], submitLabel = 'ACEPTAR', cancelLabel = 'CANCELAR', onSubmit } = {}) {
    if (current) return Promise.resolve(null);
    const back = document.activeElement;
    return new Promise(resolve => {
      const dialog = el('dialog', { id: 'md-form' });
      dialog.setAttribute('aria-labelledby', 'md-form-title');
      const form = el('form', { noValidate: true });
      form.append(el('h2', { id: 'md-form-title', textContent: title }));
      if (note) form.append(el('p', { id: 'md-form-note', className: 'note', textContent: note }));
      const inputs = fields.map(f => {
        const id = `md-form-${f.id}`;
        const input = el('input', { id, name: f.id, type: f.type || 'text', value: f.value || '', spellcheck: false });
        if (f.maxLength) input.maxLength = f.maxLength;
        input.autocomplete = f.autocomplete || 'off';
        if (note) input.setAttribute('aria-describedby', 'md-form-note');
        form.append(el('label', { htmlFor: id, textContent: f.label }), input);
        return input;
      });
      const error = el('p', { className: 'err' });
      error.setAttribute('role', 'alert');
      const cancelBtn = el('button', { type: 'button', textContent: cancelLabel });
      const okBtn = el('button', { type: 'submit', className: 'ok', textContent: submitLabel });
      form.append(error, el('div', { className: 'btns' }, cancelBtn, okBtn));
      dialog.append(form);
      document.body.append(dialog);

      let busy = false;
      const finish = values => {
        if (!current || current.dialog !== dialog) return;
        current = null;
        if (dialog.open) dialog.close();
        dialog.remove();
        try { if (back && typeof back.focus === 'function') back.focus(); } catch { /* nada */ }
        resolve(values);
      };
      const cancel = () => { if (!busy) finish(null); };

      // Escape: el navegador lanza «cancel»; se cierra a nuestra manera para devolver el foco
      dialog.addEventListener('cancel', e => { e.preventDefault(); cancel(); });
      dialog.addEventListener('close', () => finish(null));
      cancelBtn.addEventListener('click', cancel);
      // Mantener pulsado Enter al abrir no debe enviar el formulario por la repetición de tecla
      form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        if (busy) return;
        const values = Object.fromEntries(fields.map((f, i) => [f.id, inputs[i].value]));
        busy = true;
        okBtn.disabled = true;
        error.textContent = '';
        let message = null;
        try { message = onSubmit ? await onSubmit(values) : null; } catch { message = 'ALGO HA FALLADO. INTÉNTALO DE NUEVO.'; }
        busy = false;
        okBtn.disabled = false;
        if (message) {
          error.textContent = message;
          (inputs[0] || okBtn).focus();
          return;
        }
        finish(values);
      });

      current = {
        dialog,
        submit: () => { if (!busy) form.requestSubmit(okBtn); },
        cancel,
      };
      dialog.showModal();
      const first = inputs[0] || okBtn;
      first.focus();
      if (first.select) first.select();
    });
  }

  MD.form = {
    open,
    isOpen: () => Boolean(current),
    // Para el mando, que no escribe: A acepta lo que haya (el nombre por defecto) y B cancela
    submit: () => { if (current) current.submit(); },
    cancel: () => { if (current) current.cancel(); },
  };
})();
