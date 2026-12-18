// Keep the draft editor open while account and payment forms run in another tab.
document.addEventListener('DOMContentLoaded', () => {
  const fd = window.FD;
  if (!fd) return;
  let active;
  function openAccount(checkout, tool, onCancel, onSuccess) {
    if (active) return active.focus();
    const dialog = document.createElement('dialog');
    active = dialog;
    dialog.style.cssText = 'border:1px solid #bed8dc;border-radius:16px;padding:24px;max-width:min(420px,92vw);color:#172640';
    dialog.innerHTML = '<h2>MOCKCHAT STUDIO</h2><p></p><a target="_blank" rel="noopener"></a> <button type="button">Tutup</button>';
    const link = dialog.querySelector('a');
    link.href = checkout ? '/checkout' : '/login';
    link.textContent = checkout ? 'Buka checkout' : 'Masuk atau buat akun';
    dialog.querySelector('p').textContent = 'Lanjutkan di tab baru. Draf di editor ini tetap terbuka.';
    document.body.append(dialog);
    let done = false, busy = false;
    async function refresh() {
      if (busy || !dialog.open) return;
      busy = true;
      try {
        const r = await fetch('/api/auth/session', {cache:'no-store'});
        if (!r.ok) return;
        const {session} = await r.json();
        if (!session.loggedIn || (checkout && !session.premium)) return;
        const synced = await fd.signIn(session,tool);
        done = true;
        dialog.close();
        if (onSuccess) onSuccess(synced);
      } catch { dialog.querySelector('p').textContent = 'Status akun belum bisa dimuat. Buka kembali tab akun untuk mencoba lagi.'; }
      finally { busy=false; }
    }
    dialog.querySelector('button').onclick = ()=>dialog.close();
    dialog.onclose = () => {
      window.removeEventListener('focus', refresh);
      dialog.remove();
      active = null;
      if (!done && onCancel) onCancel();
    };
    window.addEventListener('focus',refresh);
    dialog.showModal();
    refresh();
  }
  if (fd.auth) fd.auth.open = (tool,cancel,success)=>openAccount(false,tool,cancel,success);
  if (fd.plans) fd.plans.choose = options=>openAccount(true,options?.tool);
});
