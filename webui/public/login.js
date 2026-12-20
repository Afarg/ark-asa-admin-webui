'use strict';

const $ = (id) => document.getElementById(id);

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
}

function show(setup) {
  $('setupForm').hidden = !setup;
  $('loginForm').hidden = setup;
}

$('setupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('error').textContent = '';
  if ($('p1').value !== $('p2').value) {
    $('error').textContent = 'パスワードが一致しません';
    return;
  }
  try {
    await post('/api/auth/setup', { password: $('p1').value });
    show(false);
  } catch (err) {
    $('error').textContent = err.message;
  }
});

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('error').textContent = '';
  try {
    await post('/api/auth/login', { password: $('pw').value });
    location.href = '/';
  } catch (err) {
    $('error').textContent = err.message;
  }
});

fetch('/api/auth/status').then((r) => r.json()).then((s) => {
  if (s.loggedIn) location.href = '/';
  else show(s.setupRequired);
});
