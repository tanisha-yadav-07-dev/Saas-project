import AppShell from '@/components/AppShell';
import ScheduleDirectory from '@/app/t/schedule/ScheduleDirectory';
import '../t/schedule/schedule.css';
export default function BookingPage(){return <AppShell active="Booking"><section className="page-intro"><span className="eyebrow">THE DIRECTORY</span><h1>Find the right professional.</h1><p>Search specialists, explore their profiles, and request a time that works for you.</p></section><ScheduleDirectory/></AppShell>}