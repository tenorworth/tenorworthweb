import { Routes, Route } from 'react-router-dom';
import Shell, { AdminOnly } from './components/Shell';
import Account from './pages/Account';
import Accounts from './pages/Accounts';
import Events from './pages/Events';
import Home from './pages/Home';
import Login from './pages/Login';
import Password from './pages/Password';
import Pipeline from './pages/Pipeline';
import Project from './pages/Project';
import Projects from './pages/Projects';
import Prospect from './pages/Prospect';
import ProspectNew from './pages/ProspectNew';
import Statements from './pages/Statements';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route element={<Shell />}>
        <Route path="/pipeline" element={<Pipeline />} />
        <Route path="/pipeline/new" element={<ProspectNew />} />
        <Route path="/pipeline/:id" element={<Prospect />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/projects/:id" element={<Project />} />
        <Route path="/statements" element={<Statements />} />
        <Route path="/password" element={<Password />} />
        <Route element={<AdminOnly />}>
          <Route path="/accounts" element={<Accounts />} />
          <Route path="/accounts/:id" element={<Account />} />
          <Route path="/events" element={<Events />} />
        </Route>
      </Route>
    </Routes>
  );
}
