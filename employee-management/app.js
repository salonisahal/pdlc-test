// Peoplebase front end. Plain JS, hash routes. All text goes through textContent (never innerHTML).

const STATUS_LABEL = { active: 'Active', on_leave: 'On leave', terminated: 'Terminated' };
const ACTION_LABEL = {
  login: 'Signed in',
  login_failed: 'Failed sign-in',
  logout: 'Signed out',
  create: 'Created',
  update: 'Updated',
  delete: 'Deleted',
  user_change: 'User changed',
  purge: 'Retention purge',
};

const state = { user: null, departments: null };
const main = document.getElementById('main');

// ---------- helpers ----------

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api/${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'ems',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  if (res.status === 401 && path !== 'auth/login') {
    state.user = null;
    renderChrome();
    location.hash = '#/login';
    throw new ApiError(401, 'Your session ended. Sign in again.');
  }
  if (!res.ok) throw new ApiError(res.status, data.error || 'Something went wrong');
  return data;
}

let toastTimer;
function toast(message) {
  const t = document.getElementById('toast');
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3200);
}

function page(title, ...children) {
  main.replaceChildren(el('section', { class: 'page' }, title, ...children));
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function heading(text, action) {
  return el('div', { class: 'page-head' }, el('h1', { text }), action || null);
}

function errorBox() {
  return el('p', { class: 'form-error', role: 'alert', hidden: true });
}

function showError(box, err) {
  box.textContent = err.message;
  box.hidden = false;
}

function field(label, input, hint) {
  const id = `f-${input.name}`;
  input.id = id;
  return el('div', { class: 'field' }, el('label', { for: id, text: label }), input, hint ? el('p', { class: 'hint', text: hint }) : null);
}

function statusCell(status) {
  return el('span', { class: `status status-${status}`, text: STATUS_LABEL[status] || status });
}

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(iso) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function isAdmin() {
  return state.user?.role === 'admin';
}

async function departments(force = false) {
  if (!state.departments || force) state.departments = (await api('departments')).items;
  return state.departments;
}

function formValues(form) {
  const out = {};
  for (const [k, v] of new FormData(form).entries()) out[k] = typeof v === 'string' ? v.trim() : v;
  return out;
}

async function submitting(form, fn) {
  const btn = form.querySelector('button[type="submit"]');
  if (btn) btn.disabled = true;
  try {
    await fn();
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- chrome ----------

function renderChrome() {
  const signedIn = Boolean(state.user);
  document.getElementById('nav').hidden = !signedIn;
  document.getElementById('who').hidden = !signedIn;
  document.getElementById('who-email').textContent = signedIn ? `${state.user.email} · ${state.user.role}` : '';
  for (const a of document.querySelectorAll('[data-admin]')) a.hidden = !isAdmin();
}

function markNav(route) {
  for (const a of document.querySelectorAll('#nav a')) {
    if (a.dataset.route === route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

window.addEventListener('scroll', () => {
  document.getElementById('topbar').classList.toggle('scrolled', window.scrollY > 4);
}, { passive: true });

document.getElementById('logout').addEventListener('click', async () => {
  try {
    await api('auth/logout', { method: 'POST', body: {} });
  } catch {
    /* already signed out */
  }
  state.user = null;
  state.departments = null;
  renderChrome();
  location.hash = '#/login';
});

// ---------- pages ----------

function loginPage() {
  const err = errorBox();
  const form = el(
    'form',
    { class: 'login-form', novalidate: true },
    field('Work email', el('input', { name: 'email', type: 'email', autocomplete: 'username', required: true, maxlength: 254 })),
    field('Password', el('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true, maxlength: 128 })),
    err,
    el('button', { type: 'submit', class: 'primary', text: 'Sign in' }),
  );
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    err.hidden = true;
    const v = formValues(form);
    if (!v.email || !form.elements.namedItem('password').value) return showError(err, new Error('Enter your email and password.'));
    submitting(form, async () => {
      try {
        const data = await api('auth/login', { method: 'POST', body: { email: v.email, password: form.elements.namedItem('password').value } });
        state.user = data.user;
        renderChrome();
        location.hash = '#/employees';
      } catch (ex) {
        form.elements.namedItem('password').value = '';
        showError(err, ex);
      }
    });
  });
  main.replaceChildren(
    el(
      'section',
      { class: 'login' },
      el('h1', { class: 'login-title', text: 'Your team, in one place' }),
      el('p', { class: 'login-sub', text: 'Sign in to look up, add and update employee records.' }),
      form,
    ),
  );
  form.elements.namedItem('email').focus();
}

async function employeesPage(params) {
  const deps = await departments();
  const q = params.get('q') || '';
  const dep = params.get('department') || '';
  const status = params.get('status') || '';
  const pageNo = Math.max(1, Number(params.get('page')) || 1);

  const search = el('input', { name: 'q', type: 'search', placeholder: 'Name, code or job title', value: q, maxlength: 80, 'aria-label': 'Search' });
  const depSel = el('select', { name: 'department', 'aria-label': 'Department' },
    el('option', { value: '', text: 'All departments' }),
    deps.map((d) => el('option', { value: d.id, text: d.name, selected: d.id === dep })));
  const statusSel = el('select', { name: 'status', 'aria-label': 'Status' },
    el('option', { value: '', text: 'Any status' }),
    Object.entries(STATUS_LABEL).map(([k, label]) => el('option', { value: k, text: label, selected: k === status })));

  const filters = el('form', { class: 'filters', role: 'search' }, search, depSel, statusSel,
    el('button', { type: 'submit', class: 'secondary', text: 'Search' }));
  const go = (pg = 1) => {
    const p = new URLSearchParams();
    const v = formValues(filters);
    if (v.q) p.set('q', v.q);
    if (v.department) p.set('department', v.department);
    if (v.status) p.set('status', v.status);
    if (pg > 1) p.set('page', String(pg));
    location.hash = `#/employees${p.toString() ? `?${p}` : ''}`;
  };
  filters.addEventListener('submit', (e) => { e.preventDefault(); go(1); });
  depSel.addEventListener('change', () => go(1));
  statusSel.addEventListener('change', () => go(1));

  const query = new URLSearchParams();
  if (q) query.set('q', q);
  if (dep) query.set('department', dep);
  if (status) query.set('status', status);
  query.set('page', String(pageNo));
  const data = await api(`employees?${query}`);

  const body = data.items.length
    ? el('table', { class: 'grid' },
      el('thead', {}, el('tr', {}, ['Name', 'Code', 'Job title', 'Department', 'Status'].map((h) => el('th', { scope: 'col', text: h })))),
      el('tbody', {}, data.items.map((e) => el('tr', {},
        el('td', {}, el('a', { href: `#/employees/${e.id}`, class: 'strong', text: e.full_name })),
        el('td', { class: 'num', text: e.employee_code }),
        el('td', { text: e.job_title }),
        el('td', { text: e.department_name || 'None' }),
        el('td', {}, statusCell(e.status))))))
    : el('div', { class: 'empty' },
      el('h2', { text: q || dep || status ? 'No employees match these filters' : 'No employees yet' }),
      el('p', { class: 'muted', text: q || dep || status ? 'Clear a filter or search for something else.' : 'Add the first employee record to get started.' }));

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const pager = el('nav', { class: 'pager', 'aria-label': 'Pages' },
    el('button', { type: 'button', class: 'secondary', disabled: pageNo <= 1, onclick: () => go(pageNo - 1), text: 'Previous' }),
    el('span', { class: 'muted num', text: `Page ${pageNo} of ${pages} · ${data.total} ${data.total === 1 ? 'employee' : 'employees'}` }),
    el('button', { type: 'button', class: 'secondary', disabled: pageNo >= pages, onclick: () => go(pageNo + 1), text: 'Next' }));

  page(heading('Employees', el('a', { href: '#/employees/new', class: 'button primary', text: 'Add employee' })),
    filters, el('div', { class: 'table-wrap' }, body), pager);
}

async function employeeFormPage(id) {
  const [deps, lookup, current] = await Promise.all([
    departments(),
    api('employees?lookup=1'),
    id ? api(`employees/${id}`).then((d) => d.employee) : Promise.resolve(null),
  ]);
  const v = current || { status: 'active' };
  const input = (name, attrs = {}) => el('input', { name, value: v[name] || '', ...attrs });
  const err = errorBox();

  const form = el('form', { class: 'record-form', novalidate: true },
    el('div', { class: 'form-grid' },
      field('Full name', input('full_name', { required: true, maxlength: 120, autocomplete: 'off' })),
      field('Employee code', input('employee_code', { required: true, maxlength: 20, pattern: '[A-Za-z0-9-]+' }), 'Letters, digits and "-".'),
      field('Work email', input('work_email', { type: 'email', required: true, maxlength: 254, autocomplete: 'off' })),
      field('Phone', input('phone', { type: 'tel', maxlength: 20, autocomplete: 'off' }), 'Optional.'),
      field('Job title', input('job_title', { required: true, maxlength: 120 })),
      field('Hire date', input('hire_date', { type: 'date', required: true })),
      field('Department', el('select', { name: 'department_id' },
        el('option', { value: '', text: 'No department' }),
        deps.map((d) => el('option', { value: d.id, text: d.name, selected: d.id === v.department_id })))),
      field('Manager', el('select', { name: 'manager_id' },
        el('option', { value: '', text: 'No manager' }),
        lookup.items.filter((m) => m.id !== id).map((m) =>
          el('option', { value: m.id, text: `${m.full_name} (${m.employee_code})`, selected: m.id === v.manager_id })))),
      field('Status', el('select', { name: 'status' },
        Object.entries(STATUS_LABEL).map(([k, label]) => el('option', { value: k, text: label, selected: k === v.status }))))),
    err,
    el('div', { class: 'form-actions' },
      el('button', { type: 'submit', class: 'primary', text: id ? 'Save changes' : 'Add employee' }),
      el('a', { href: id ? `#/employees/${id}` : '#/employees', class: 'link-button', text: 'Cancel' })));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    err.hidden = true;
    const values = formValues(form);
    for (const [name, label] of [['full_name', 'Full name'], ['employee_code', 'Employee code'], ['work_email', 'Work email'], ['job_title', 'Job title'], ['hire_date', 'Hire date']]) {
      if (!values[name]) return showError(err, new Error(`${label} is required.`));
    }
    submitting(form, async () => {
      try {
        const data = id
          ? await api(`employees/${id}`, { method: 'PUT', body: values })
          : await api('employees', { method: 'POST', body: values });
        state.departments = null;
        toast(id ? 'Changes saved' : 'Employee added');
        location.hash = `#/employees/${data.employee.id}`;
      } catch (ex) {
        showError(err, ex);
      }
    });
  });

  page(heading(id ? `Edit ${current.full_name}` : 'Add employee'), form);
  form.elements.namedItem('full_name').focus();
}

async function employeeDetailPage(id) {
  const { employee: e } = await api(`employees/${id}`);
  const row = (label, value) => [el('dt', { text: label }), el('dd', {}, value || el('span', { class: 'muted', text: 'Not set' }))];
  const actions = el('div', { class: 'head-actions' },
    el('a', { href: `#/employees/${id}/edit`, class: 'button primary', text: 'Edit' }));
  if (isAdmin()) {
    actions.append(el('button', {
      type: 'button',
      class: 'danger',
      text: 'Delete',
      onclick: async () => {
        if (!confirm(`Delete ${e.full_name}? The record is removed from lists now and purged after 90 days.`)) return;
        try {
          await api(`employees/${id}`, { method: 'DELETE' });
          state.departments = null;
          toast('Employee deleted');
          location.hash = '#/employees';
        } catch (ex) {
          toast(ex.message);
        }
      },
    }));
  }
  page(
    el('a', { href: '#/employees', class: 'back', text: '← All employees' }),
    heading(e.full_name, actions),
    el('p', { class: 'subtitle' }, `${e.job_title} · `, statusCell(e.status)),
    el('dl', { class: 'record' },
      row('Employee code', e.employee_code),
      row('Work email', el('a', { href: `mailto:${e.work_email}`, text: e.work_email })),
      row('Phone', e.phone),
      row('Department', e.department_name),
      row('Manager', e.manager_id && e.manager_name ? el('a', { href: `#/employees/${e.manager_id}`, text: e.manager_name }) : null),
      row('Hire date', formatDate(e.hire_date)),
      row('Last updated', formatDateTime(e.updated_at))),
  );
}

async function departmentsPage() {
  const deps = await departments(true);
  const list = deps.length
    ? el('table', { class: 'grid narrow' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Department' }), el('th', { scope: 'col', class: 'num', text: 'Employees' }))),
      el('tbody', {}, deps.map((d) => el('tr', {},
        el('td', {}, el('a', { href: `#/employees?department=${d.id}`, class: 'strong', text: d.name })),
        el('td', { class: 'num', text: String(d.employees) })))))
    : el('div', { class: 'empty' }, el('h2', { text: 'No departments yet' }),
      el('p', { class: 'muted', text: isAdmin() ? 'Add one below.' : 'An admin can add departments.' }));

  let addForm = null;
  if (isAdmin()) {
    const err = errorBox();
    addForm = el('form', { class: 'inline-form', novalidate: true },
      el('h2', { text: 'Add a department' }),
      el('div', { class: 'inline-row' },
        field('Name', el('input', { name: 'name', required: true, maxlength: 80 })),
        el('button', { type: 'submit', class: 'primary', text: 'Add' })),
      err);
    addForm.addEventListener('submit', (e) => {
      e.preventDefault();
      err.hidden = true;
      const { name } = formValues(addForm);
      if (!name) return showError(err, new Error('Name is required.'));
      submitting(addForm, async () => {
        try {
          await api('departments', { method: 'POST', body: { name } });
          toast('Department added');
          departmentsPage();
        } catch (ex) {
          showError(err, ex);
        }
      });
    });
  }
  page(heading('Departments'), el('div', { class: 'table-wrap' }, list), addForm);
}

async function reportsPage() {
  const data = await api('reports/headcount');
  const max = Math.max(1, ...data.items.map((r) => r.active));
  const table = data.items.length
    ? el('table', { class: 'grid report' },
      el('thead', {}, el('tr', {},
        el('th', { scope: 'col', text: 'Department' }),
        el('th', { scope: 'col', class: 'num', text: 'Active' }),
        el('th', { scope: 'col', text: 'Share', class: 'bar-col' }))),
      el('tbody', {}, data.items.map((r) => {
        const bar = el('span', { class: 'bar' });
        bar.style.width = `${(r.active / max) * 100}%`;
        return el('tr', {},
          el('td', { text: r.department }),
          el('td', { class: 'num', text: String(r.active) }),
          el('td', { class: 'bar-col' }, el('span', { class: 'bar-track' }, bar)));
      })),
      el('tfoot', {}, el('tr', {}, el('th', { scope: 'row', text: 'Total' }), el('td', { class: 'num strong', text: String(data.total) }), el('td', { class: 'bar-col' }))))
    : el('div', { class: 'empty' }, el('h2', { text: 'Nothing to count yet' }), el('p', { class: 'muted', text: 'Active employees appear here by department.' }));
  page(heading('Headcount by department'),
    el('p', { class: 'muted lede', text: 'Active employees only. People on leave and terminated records are left out.' }),
    el('div', { class: 'table-wrap' }, table));
}

async function usersPage() {
  if (!isAdmin()) return forbiddenPage();
  const data = await api('users');
  const roleSelect = (u) => {
    const s = el('select', { 'aria-label': `Role for ${u.email}`, disabled: u.id === state.user.id },
      el('option', { value: 'hr', text: 'HR', selected: u.role === 'hr' }),
      el('option', { value: 'admin', text: 'Admin', selected: u.role === 'admin' }));
    s.addEventListener('change', () => updateUser(u, { role: s.value }));
    return s;
  };
  const activeToggle = (u) => {
    const box = el('input', { type: 'checkbox', checked: u.active, disabled: u.id === state.user.id, 'aria-label': `Active: ${u.email}` });
    box.addEventListener('change', () => updateUser(u, { active: box.checked }));
    return el('label', { class: 'switch' }, box, el('span', { text: u.active ? 'Active' : 'Inactive' }));
  };
  const resetBtn = (u) => el('button', {
    type: 'button',
    class: 'link-button',
    text: 'Reset password',
    onclick: () => {
      const pw = prompt(`New password for ${u.email} (12 to 128 characters). Share it with them in person or by a secure channel.`);
      if (pw) updateUser(u, { password: pw });
    },
  });

  const table = el('table', { class: 'grid' },
    el('thead', {}, el('tr', {}, ['Email', 'Role', 'Access', 'Added', ''].map((h) => el('th', { scope: 'col', text: h })))),
    el('tbody', {}, data.items.map((u) => el('tr', {},
      el('td', {}, el('span', { class: 'strong', text: u.email }), u.locked ? el('span', { class: 'status status-terminated', text: 'Locked' }) : null),
      el('td', {}, roleSelect(u)),
      el('td', {}, activeToggle(u)),
      el('td', { class: 'num', text: formatDate(u.created_at) }),
      el('td', {}, resetBtn(u))))));

  const err = errorBox();
  const form = el('form', { class: 'inline-form', novalidate: true },
    el('h2', { text: 'Add a user' }),
    el('div', { class: 'form-grid three' },
      field('Email', el('input', { name: 'email', type: 'email', required: true, maxlength: 254, autocomplete: 'off' })),
      field('Starting password', el('input', { name: 'password', type: 'password', required: true, minlength: 12, maxlength: 128, autocomplete: 'new-password' }), 'At least 12 characters.'),
      field('Role', el('select', { name: 'role' }, el('option', { value: 'hr', text: 'HR' }), el('option', { value: 'admin', text: 'Admin' })))),
    err,
    el('div', { class: 'form-actions' }, el('button', { type: 'submit', class: 'primary', text: 'Add user' })));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    err.hidden = true;
    const v = formValues(form);
    if (!v.email) return showError(err, new Error('Email is required.'));
    if (form.elements.namedItem('password').value.length < 12) return showError(err, new Error('The password must be at least 12 characters.'));
    submitting(form, async () => {
      try {
        await api('users', { method: 'POST', body: { email: v.email, password: form.elements.namedItem('password').value, role: v.role } });
        toast('User added');
        usersPage();
      } catch (ex) {
        showError(err, ex);
      }
    });
  });

  page(heading('Users'),
    el('p', { class: 'muted lede', text: 'People who can sign in. Admins manage users and delete records; HR adds and edits employees. Review this list regularly.' }),
    el('div', { class: 'table-wrap' }, table), form);
}

async function updateUser(u, changes) {
  try {
    await api(`users/${u.id}`, { method: 'PUT', body: changes });
    toast('password' in changes ? 'Password reset' : 'User updated');
  } catch (ex) {
    toast(ex.message);
  }
  usersPage();
}

async function auditPage(params) {
  if (!isAdmin()) return forbiddenPage();
  const pageNo = Math.max(1, Number(params.get('page')) || 1);
  const data = await api(`audit?page=${pageNo}`);
  const describe = (a) => {
    const d = a.detail || {};
    const parts = [];
    if (Array.isArray(d.fields) && d.fields.length) parts.push(`fields: ${d.fields.join(', ')}`);
    if (d.change) parts.push(d.change);
    if (d.role) parts.push(`role ${d.role}`);
    if (typeof d.active === 'boolean') parts.push(d.active ? 'activated' : 'deactivated');
    if (d.reason) parts.push(d.reason.replace(/_/g, ' '));
    if (d.email) parts.push(d.email);
    if (typeof d.employees === 'number') parts.push(`${d.employees} employees, ${d.expired_sessions} sessions removed`);
    return parts.join(' · ');
  };
  const table = el('table', { class: 'grid' },
    el('thead', {}, el('tr', {}, ['When', 'Who', 'Action', 'Record', 'Detail', 'Network'].map((h) => el('th', { scope: 'col', text: h })))),
    el('tbody', {}, data.items.map((a) => el('tr', {},
      el('td', { class: 'num nowrap', text: formatDateTime(a.at) }),
      el('td', { text: a.user || 'System' }),
      el('td', {}, el('span', { class: a.action === 'login_failed' ? 'status status-terminated' : 'strong', text: ACTION_LABEL[a.action] || a.action })),
      el('td', {}, a.entity === 'employee' && a.entity_id && a.action !== 'purge'
        ? el('a', { href: `#/employees/${a.entity_id}`, text: 'Employee' })
        : (a.entity || '')),
      el('td', { class: 'muted', text: describe(a) }),
      el('td', { class: 'num muted', text: a.ip_prefix || '' })))));
  const pager = el('nav', { class: 'pager', 'aria-label': 'Pages' },
    el('button', { type: 'button', class: 'secondary', disabled: pageNo <= 1, onclick: () => (location.hash = `#/audit?page=${pageNo - 1}`), text: 'Newer' }),
    el('span', { class: 'muted num', text: `Page ${pageNo}` }),
    el('button', { type: 'button', class: 'secondary', disabled: !data.hasMore, onclick: () => (location.hash = `#/audit?page=${pageNo + 1}`), text: 'Older' }));
  page(heading('Audit log'),
    el('p', { class: 'muted lede', text: 'Every sign-in, failed sign-in and change, newest first. Entries cannot be edited or removed.' }),
    el('div', { class: 'table-wrap' }, table), pager);
}

function forbiddenPage() {
  page(heading('Not available'), el('p', { class: 'muted', text: 'This page is for admins.' }));
}

function notFoundPage() {
  page(heading('Page not found'), el('p', {}, el('a', { href: '#/employees', text: 'Go to employees' })));
}

// ---------- router ----------

const UUID = '[0-9a-f-]{36}';
const routes = [
  [/^\/login$/, () => loginPage(), null],
  [/^\/employees$/, (m, p) => employeesPage(p), 'employees'],
  [/^\/employees\/new$/, () => employeeFormPage(null), 'employees'],
  [new RegExp(`^/employees/(${UUID})$`), (m) => employeeDetailPage(m[1]), 'employees'],
  [new RegExp(`^/employees/(${UUID})/edit$`), (m) => employeeFormPage(m[1]), 'employees'],
  [/^\/departments$/, () => departmentsPage(), 'departments'],
  [/^\/reports$/, () => reportsPage(), 'reports'],
  [/^\/users$/, () => usersPage(), 'users'],
  [/^\/audit$/, (m, p) => auditPage(p), 'audit'],
];

async function route() {
  const raw = location.hash.replace(/^#/, '') || '/employees';
  const [path, qs] = raw.split('?');
  const params = new URLSearchParams(qs || '');

  if (!state.user && path !== '/login') {
    try {
      state.user = (await api('auth/me')).user;
      renderChrome();
    } catch {
      return;
    }
  }
  if (state.user && path === '/login') {
    location.hash = '#/employees';
    return;
  }

  for (const [re, render, nav] of routes) {
    const m = re.exec(path);
    if (!m) continue;
    markNav(nav);
    try {
      await render(m, params);
    } catch (ex) {
      if (ex.status === 401) return;
      page(heading(ex.status === 404 ? 'Not found' : 'Could not load this page'),
        el('p', { class: 'muted', text: ex.message }),
        el('p', {}, el('a', { href: '#/employees', text: 'Back to employees' })));
    }
    return;
  }
  notFoundPage();
}

window.addEventListener('hashchange', route);
route();
