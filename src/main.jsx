import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const statusLabels = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  DONE: 'Done'
};

const priorityLabels = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High'
};

function apiClient(token, onUnauthorized) {
  return async function api(path, options = {}) {
    const response = await fetch(`/api${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers
      }
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) onUnauthorized?.();
    if (!response.ok) throw new Error(data.message || 'Request failed.');
    return data;
  };
}

function formatDate(value) {
  if (!value) return 'No due date';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));
}

function isOverdue(task) {
  return task.dueDate && task.status !== 'DONE' && new Date(task.dueDate) < new Date();
}

function Auth({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'MEMBER' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const payload = mode === 'signup'
        ? form
        : { email: form.email, password: form.password };
      const response = await fetch(`/api/auth/${mode === 'signup' ? 'signup' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Authentication failed.');
      onAuth(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div>
          <p className="eyebrow">Project operations</p>
          <h1>Task Manager</h1>
          <p className="muted">Create projects, bring teammates in, assign work, and keep delivery status visible.</p>
        </div>
        <form className="form" onSubmit={submit}>
          <div className="segmented">
            <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Login</button>
            <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => setMode('signup')}>Signup</button>
          </div>
          {mode === 'signup' && (
            <label>
              Name
              <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required minLength={2} />
            </label>
          )}
          <label>
            Email
            <input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
          </label>
          <label>
            Password
            <input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required minLength={6} />
          </label>
          {mode === 'signup' && (
            <label>
              Role
              <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>
                <option value="MEMBER">Member</option>
                <option value="ADMIN">Admin</option>
              </select>
            </label>
          )}
          {error && <p className="error">{error}</p>}
          <button className="primary" disabled={loading}>{loading ? 'Please wait...' : mode === 'signup' ? 'Create account' : 'Login'}</button>
        </form>
      </section>
    </main>
  );
}

function Dashboard({ api, refreshKey }) {
  const [dashboard, setDashboard] = useState(null);

  useEffect(() => {
    api('/dashboard').then(setDashboard).catch(console.error);
  }, [api, refreshKey]);

  if (!dashboard) return <section className="panel">Loading dashboard...</section>;

  const cards = [
    ['Projects', dashboard.summary.projects],
    ['Tasks', dashboard.summary.tasks],
    ['In progress', dashboard.summary.inProgress],
    ['Overdue', dashboard.summary.overdue]
  ];

  return (
    <section className="dashboard">
      <div className="metric-grid">
        {cards.map(([label, value]) => (
          <div className="metric" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="panel">
        <div className="panel-title">
          <h2>Upcoming work</h2>
          <span>{dashboard.summary.done} done</span>
        </div>
        <div className="task-list">
          {dashboard.tasks.length === 0 && <p className="muted">No tasks yet.</p>}
          {dashboard.tasks.map((task) => (
            <article className="task-row" key={task.id}>
              <div>
                <h3>{task.title}</h3>
                <p>{task.project.name} · {task.assignee?.name || 'Unassigned'}</p>
              </div>
              <div className="row-actions">
                <span className={`pill ${task.status.toLowerCase()}`}>{statusLabels[task.status]}</span>
                <span className={isOverdue(task) ? 'danger-text' : 'muted'}>{formatDate(task.dueDate)}</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function ProjectForm({ api, onCreated }) {
  const [form, setForm] = useState({ name: '', description: '' });
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    try {
      await api('/projects', { method: 'POST', body: JSON.stringify(form) });
      setForm({ name: '', description: '' });
      onCreated();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="form compact" onSubmit={submit}>
      <h2>New project</h2>
      <label>
        Project name
        <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} minLength={3} required />
      </label>
      <label>
        Description
        <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="primary">Create project</button>
    </form>
  );
}

function TaskForm({ api, project, onCreated }) {
  const [form, setForm] = useState({ title: '', description: '', priority: 'MEDIUM', dueDate: '', assigneeId: '' });
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/projects/${project.id}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          dueDate: form.dueDate ? new Date(form.dueDate).toISOString() : null,
          assigneeId: form.assigneeId || null
        })
      });
      setForm({ title: '', description: '', priority: 'MEDIUM', dueDate: '', assigneeId: '' });
      onCreated();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="form compact" onSubmit={submit}>
      <h2>New task</h2>
      <label>
        Title
        <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} minLength={3} required />
      </label>
      <label>
        Assignee
        <select value={form.assigneeId} onChange={(event) => setForm({ ...form, assigneeId: event.target.value })}>
          <option value="">Unassigned</option>
          {project.members.map((member) => (
            <option key={member.userId} value={member.userId}>{member.user.name}</option>
          ))}
        </select>
      </label>
      <div className="split">
        <label>
          Priority
          <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
            {Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>
          Due date
          <input type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} />
        </label>
      </div>
      <label>
        Description
        <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="primary">Add task</button>
    </form>
  );
}

function ProjectDetail({ api, projectId, onChanged }) {
  const [project, setProject] = useState(null);
  const [memberEmail, setMemberEmail] = useState('');
  const [error, setError] = useState('');

  async function load() {
    const data = await api(`/projects/${projectId}`);
    setProject(data.project);
  }

  useEffect(() => {
    setProject(null);
    load().catch(console.error);
  }, [projectId]);

  async function addMember(event) {
    event.preventDefault();
    setError('');
    try {
      await api(`/projects/${project.id}/members`, { method: 'POST', body: JSON.stringify({ email: memberEmail }) });
      setMemberEmail('');
      await load();
      onChanged();
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateStatus(taskId, status) {
    await api(`/tasks/${taskId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    await load();
    onChanged();
  }

  if (!project) return <section className="panel grow">Loading project...</section>;

  const statusGroups = ['TODO', 'IN_PROGRESS', 'DONE'].map((status) => ({
    status,
    tasks: project.tasks.filter((task) => task.status === status)
  }));

  return (
    <section className="project-detail">
      <div className="project-heading">
        <div>
          <h2>{project.name}</h2>
          <p className="muted">{project.description || 'No description yet.'}</p>
        </div>
        <div className="team-stack">
          {project.members.map((member) => <span key={member.id}>{member.user.name}</span>)}
        </div>
      </div>
      <div className="detail-grid">
        <div className="workspace">
          {statusGroups.map((group) => (
            <div className="column" key={group.status}>
              <h3>{statusLabels[group.status]}</h3>
              {group.tasks.length === 0 && <p className="muted small">No tasks</p>}
              {group.tasks.map((task) => (
                <article className="task-card" key={task.id}>
                  <div className="task-topline">
                    <strong>{task.title}</strong>
                    <span className={`priority ${task.priority.toLowerCase()}`}>{priorityLabels[task.priority]}</span>
                  </div>
                  <p>{task.description || 'No description.'}</p>
                  <div className="task-meta">
                    <span>{task.assignee?.name || 'Unassigned'}</span>
                    <span className={isOverdue(task) ? 'danger-text' : ''}>{formatDate(task.dueDate)}</span>
                  </div>
                  <select value={task.status} onChange={(event) => updateStatus(task.id, event.target.value)}>
                    {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </article>
              ))}
            </div>
          ))}
        </div>
        <aside className="side-forms">
          <TaskForm api={api} project={project} onCreated={() => { load(); onChanged(); }} />
          <form className="form compact" onSubmit={addMember}>
            <h2>Add member</h2>
            <label>
              User email
              <input type="email" value={memberEmail} onChange={(event) => setMemberEmail(event.target.value)} required />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="secondary">Add to team</button>
          </form>
        </aside>
      </div>
    </section>
  );
}

function App() {
  const [session, setSession] = useState(() => {
    const raw = localStorage.getItem('task-manager-session');
    return raw ? JSON.parse(raw) : null;
  });
  const [projects, setProjects] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const api = useMemo(() => apiClient(session?.token, () => setSession(null)), [session?.token]);

  function saveSession(nextSession) {
    setSession(nextSession);
    localStorage.setItem('task-manager-session', JSON.stringify(nextSession));
  }

  function logout() {
    localStorage.removeItem('task-manager-session');
    setSession(null);
  }

  async function loadProjects() {
    if (!session) return;
    const data = await api('/projects');
    setProjects(data.projects);
    setSelectedId((current) => current || data.projects[0]?.id || '');
  }

  useEffect(() => {
    loadProjects().catch(console.error);
  }, [api, session, refreshKey]);

  if (!session) return <Auth onAuth={saveSession} />;

  const selectedProject = projects.find((project) => project.id === selectedId);
  const emptyProjectMessage = session.user.role === 'ADMIN'
    ? 'No projects yet. Create your first project from the form on the right.'
    : 'No projects assigned yet. Ask an Admin to add this email to a project team.';

  return (
    <main className="app-shell">
      <nav className="sidebar">
        <div>
          <p className="eyebrow">Task Manager</p>
          <h1>Workspace</h1>
        </div>
        <div className="user-chip">
          <strong>{session.user.name}</strong>
          <span>{session.user.role}</span>
        </div>
        <div className="project-nav">
          {projects.map((project) => (
            <button key={project.id} className={project.id === selectedId ? 'active' : ''} onClick={() => setSelectedId(project.id)}>
              <span>{project.name}</span>
              <small>{project.tasks.length} tasks</small>
            </button>
          ))}
        </div>
        <button className="ghost" onClick={logout}>Logout</button>
      </nav>
      <section className="main-content">
        <Dashboard api={api} refreshKey={refreshKey} />
        <div className="content-row">
          {selectedProject ? (
            <ProjectDetail api={api} projectId={selectedProject.id} onChanged={() => setRefreshKey((value) => value + 1)} />
          ) : (
            <section className="panel grow empty-state">
              <h2>No projects visible</h2>
              <p className="muted">{emptyProjectMessage}</p>
              {session.user.role === 'MEMBER' && (
                <p className="muted">Current account: {session.user.email}</p>
              )}
            </section>
          )}
          {session.user.role === 'ADMIN' && (
            <aside className="admin-panel">
              <ProjectForm api={api} onCreated={() => setRefreshKey((value) => value + 1)} />
            </aside>
          )}
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
