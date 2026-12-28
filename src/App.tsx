import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { DashboardPage } from "@/pages/DashboardPage";
import { PreJoinPage } from "@/pages/PreJoinPage";
import { MeetingRoomPage } from "@/pages/MeetingRoomPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/join/:meetingCode" element={<PreJoinPage />} />
        <Route path="/room/:meetingCode" element={<MeetingRoomPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
