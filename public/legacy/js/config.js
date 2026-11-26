// ============================================================
//  Supabase settings (shared by index.html and planner.html)
//  The anon key is public by design: Row Level Security in
//  supabase/migrations decides what each visitor can read/write.
// ============================================================
const SUPABASE_URL = 'https://ujinmvuodyvgatzdnvjz.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVqaW5tdnVvZHl2Z2F0emRudmp6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUxMzI2MjksImV4cCI6MjExMDcwODYyOX0.lPOiuRpkk4sHzq1wNuggWtaNHi73rKPoG45mrPfwVuk';
// Default coordinator login (a user in Supabase > Authentication > Users,
// also listed in table rot_coordinators). The sign-in form lets you change it.
const COORD_EMAIL = 'yling@mednet.ucla.edu';
