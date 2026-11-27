import ProfileForm from "@/components/admin/ProfileForm";
import { readContentFresh } from "@/lib/content";

export default async function ProfilePage() {
  const { profile } = await readContentFresh();
  return <ProfileForm profile={profile} />;
}
