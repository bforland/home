import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthGate } from './components/AuthGate'
import { AppShell } from './components/AppShell'
import { Feed } from './routes/Feed'
import { LogSet } from './routes/LogSet'
import { SetDetail } from './routes/SetDetail'
import { EditSet } from './routes/EditSet'
import { Opportunities } from './routes/Opportunities'
import { Profile } from './routes/Profile'
import { ScoutLog } from './routes/ScoutLog'
import { Bits } from './routes/Bits'
import { Mics } from './routes/Mics'
import { Record } from './routes/Record'

export function App() {
  // Record is outside sign-in, so it opens with no signal.
  return <HashRouter><Routes>
    <Route path="/record" element={<Record />} />
    <Route path="*" element={<SignedIn />} />
  </Routes></HashRouter>
}

function SignedIn() {
  return <AuthGate><AppShell><Routes>
    <Route path="/" element={<Feed />} />
    <Route path="/log" element={<LogSet />} />
    <Route path="/sets/:setId" element={<SetDetail />} />
    <Route path="/sets/:setId/edit" element={<EditSet />} />
    <Route path="/opportunities" element={<Opportunities />} />
    <Route path="/profile" element={<Profile />} />
    <Route path="/scout-log" element={<ScoutLog />} />
    <Route path="/mics" element={<Mics />} />
    <Route path="/bits" element={<Bits />} />
    <Route path="/bits/:bitId" element={<Bits />} />
    <Route path="/bits/:bitId/:versionId" element={<Bits />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></AppShell></AuthGate>
}
