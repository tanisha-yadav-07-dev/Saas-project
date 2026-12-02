import { notFound } from 'next/navigation';
import '../schedule.css';
import ProfessionalDetails from './ProfessionalDetails';
import { professionals } from '../professionals';

export function generateStaticParams() {
  return professionals.map(profile => ({ slug: profile.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const profile = professionals.find(item => item.slug === slug);
  return { title: profile ? `${profile.name} | FORMA·STUDIO` : 'Professional profile' };
}

export default async function ProfessionalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const profile = professionals.find(item => item.slug === slug);
  if (!profile) notFound();
  return <ProfessionalDetails profile={profile} />;
}
