-- SchoolBox Migration 0003: Idempotent Illustrative Sample Data Seed
-- All rows here are marked is_sample = true so the UI clearly distinguishes
-- illustrative demo content from real community-submitted contributions.

-- ---------------------------------------------------------------------------
-- Schools (8 illustrative profiles from baseline DEFAULT_STATE)
-- ---------------------------------------------------------------------------
INSERT INTO public.schools (
  id, slug, name, city, state, board, type, established,
  student_teacher_ratio, fee_tier, image_key, tags,
  principal_approve_baseline, about, is_sample, status
) VALUES
  (
    '11111111-1111-4111-8111-000000000001', 'horizon-global-school-noida',
    'Horizon Global School', 'Noida', 'Uttar Pradesh', 'CBSE', 'Day', 2009,
    '22:1', 'Premium', 'campus_1',
    ARRAY['Timely Salary', 'Smart Classrooms', 'High Autonomy'],
    86,
    'Co-educational senior secondary campus focused on experiential STEM learning, robotics labs, and regular teacher upskilling workshops.',
    true, 'approved'
  ),
  (
    '11111111-1111-4111-8111-000000000002', 'emerald-valley-international-bengaluru',
    'Emerald Valley International', 'Bengaluru', 'Karnataka', 'IB', 'Day-cum-Boarding', 2012,
    '14:1', 'Premium', 'campus_3',
    ARRAY['IB Trained Faculty', 'Top Pay', 'Global Exchange'],
    91,
    'Inquiry-driven international school offering PYP, MYP, and DP pathways with collaborative department rooms and modern sports arenas.',
    true, 'approved'
  ),
  (
    '11111111-1111-4111-8111-000000000003', 'saraswati-vidya-niketan-lucknow',
    'Saraswati Vidya Niketan', 'Lucknow', 'Uttar Pradesh', 'CBSE', 'Day', 1998,
    '28:1', 'Moderate', 'campus_2',
    ARRAY['Strong Academics', 'Job Security', 'Disciplined'],
    78,
    'Well-established academic school recognized for strong board results, affordable fees, and structured mentorship for junior teachers.',
    true, 'approved'
  ),
  (
    '11111111-1111-4111-8111-000000000004', 'vindhya-valley-public-school-varanasi',
    'Vindhya Valley Public School', 'Varanasi', 'Uttar Pradesh', 'CBSE', 'Day', 2005,
    '26:1', 'Moderate', 'campus_1',
    ARRAY['Supportive Staff', 'Low Attrition', 'Clean Campus'],
    82,
    'Community-rooted campus serving families across eastern UP with balanced academics, annual science expos, and friendly work culture.',
    true, 'approved'
  ),
  (
    '11111111-1111-4111-8111-000000000005', 'deccan-heritage-academy-pune',
    'Deccan Heritage Academy', 'Pune', 'Maharashtra', 'ICSE', 'Day', 2003,
    '20:1', 'Moderate', 'campus_2',
    ARRAY['Work-Life Balance', 'English Excellence', 'Arts Focus'],
    88,
    'ICSE academy praised for humane workload scheduling, theater and literature clubs, and transparent appraisal cycles.',
    true, 'approved'
  ),
  (
    '11111111-1111-4111-8111-000000000006', 'pink-city-modern-school-jaipur',
    'Pink City Modern School', 'Jaipur', 'Rajasthan', 'ICSE', 'Day-cum-Boarding', 1995,
    '24:1', 'Moderate', 'campus_3',
    ARRAY['Boarding Perks', 'Sports Culture', 'Legacy Brand'],
    74,
    'Historic residential and day school combining traditional values with digital classrooms and competitive inter-school athletics.',
    true, 'approved'
  ),
  (
    '11111111-1111-4111-8111-000000000007', 'cyberabad-scholars-high-hyderabad',
    'Cyberabad Scholars High', 'Hyderabad', 'Telangana', 'CBSE', 'Day', 2015,
    '21:1', 'Premium', 'campus_1',
    ARRAY['Tech Enabled', 'Annual Appraisal', 'Coding Labs'],
    80,
    'Fast-growing tech-forward school integrating AI literacy, digital grading workflows, and performance-linked teacher bonuses.',
    true, 'approved'
  ),
  (
    '11111111-1111-4111-8111-000000000008', 'aravalli-state-model-school-gurugram',
    'Aravalli State Model School', 'Gurugram', 'Haryana', 'State', 'Day', 2001,
    '30:1', 'Affordable', 'campus_2',
    ARRAY['Affordable Fees', 'Fixed Hours', 'Nearby Transit'],
    70,
    'Accessible neighborhood school with fixed 8 AM to 2 PM timings, supportive parent-teacher association, and steady growth.',
    true, 'approved'
  )
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Reviews (10 illustrative sample reviews)
-- ---------------------------------------------------------------------------
INSERT INTO public.reviews (
  id, school_id, role, tenure, title, rating,
  wlb_rating, salary_rating, mgmt_rating, infra_rating, growth_rating,
  pros, cons, advice, recommend, helpful_count, is_sample, status, submitted_date
) VALUES
  (
    '22222222-2222-4222-8222-000000000001', '11111111-1111-4111-8111-000000000001',
    'Teacher / Faculty', 'Current Teacher · 3 yrs', 'Great labs and zero salary delays', 5,
    4, 5, 4, 5, 5,
    'Salaries hit the account on the 1st of every month. Science labs and smart boards are genuinely maintained.',
    'Annual day and inspection months can get hectic with weekend prep.',
    'Keep reducing duplicate paper registers since the ERP already tracks attendance.',
    true, 18, true, 'approved', '2026-12-12'
  ),
  (
    '22222222-2222-4222-8222-000000000002', '11111111-1111-4111-8111-000000000001',
    'Parent', 'Parent · Grade 7', 'Teachers actually know every child by name', 4,
    4, 4, 4, 5, 4,
    'Approachable class teachers, detailed PTM feedback, and balanced homework policy.',
    'Transport fee increases every academic session.',
    'Introduce optional weekend sports coaching for middle school.',
    true, 11, true, 'approved', '2026-11-28'
  ),
  (
    '22222222-2222-4222-8222-000000000003', '11111111-1111-4111-8111-000000000002',
    'Teacher / Faculty', 'Current Faculty · 2 yrs', 'Best IB pay and professional respect', 5,
    5, 5, 5, 5, 5,
    'Sponsored IB workshops, low student-teacher ratio, and real freedom to design inquiry units.',
    'Documentation for IB moderation takes effort during February–March.',
    'Add one extra planning period for DP supervisors.',
    true, 24, true, 'approved', '2026-12-19'
  ),
  (
    '22222222-2222-4222-8222-000000000004', '11111111-1111-4111-8111-000000000002',
    'Student / Alumni', 'Alumni · Class of 2025', 'Encourages curiosity over rote learning', 5,
    4, 4, 5, 5, 5,
    'Library is fantastic, counselors help early with college essays, and debates are vibrant.',
    'Tuition is steep compared to city average.',
    'Expand merit scholarships for local students.',
    true, 14, true, 'approved', '2026-10-15'
  ),
  (
    '22222222-2222-4222-8222-000000000005', '11111111-1111-4111-8111-000000000003',
    'Teacher / Faculty', 'Former Teacher · 4 yrs', 'Strong academics, conservative management', 4,
    3, 3, 3, 4, 4,
    'Very stable job security and respectful student body. Good place to build teaching fundamentals.',
    'Increments are flat around 5–6% regardless of extra duties.',
    'Tie annual increments more closely to performance and innovation.',
    true, 15, true, 'approved', '2026-11-10'
  ),
  (
    '22222222-2222-4222-8222-000000000006', '11111111-1111-4111-8111-000000000004',
    'Teacher / Faculty', 'Current Teacher · 2 yrs', 'Warm faculty culture and realistic hours', 4,
    5, 4, 4, 4, 4,
    'Management genuinely listens to faculty. Rarely asked to stay past 2:45 PM.',
    'Senior computer lab needs newer desktops.',
    'Invest in updated software licenses for Classes 9–12 CS.',
    true, 9, true, 'approved', '2026-12-04'
  ),
  (
    '22222222-2222-4222-8222-000000000007', '11111111-1111-4111-8111-000000000005',
    'Teacher / Faculty', 'Current Teacher · 5 yrs', 'Gold standard for work-life balance', 5,
    5, 4, 5, 4, 4,
    'Clear academic calendar shared in April, generous casual leave policy, zero WhatsApp pings after 5 PM.',
    'Cafeteria options for staff could be healthier.',
    'Keep protecting faculty boundaries—it is why attrition stays under 5%.',
    true, 21, true, 'approved', '2026-12-21'
  ),
  (
    '22222222-2222-4222-8222-000000000008', '11111111-1111-4111-8111-000000000006',
    'Admin / Staff', 'Current Staff · 3 yrs', 'Legacy reputation with busy residential life', 3,
    2, 3, 3, 4, 3,
    'Housing accommodation on campus helps save rent, and sports facilities are top tier.',
    'Weekend hostel duties reduce personal downtime.',
    'Rotate hostel duties fairly across a wider staff roster.',
    false, 7, true, 'approved', '2026-09-22'
  ),
  (
    '22222222-2222-4222-8222-000000000009', '11111111-1111-4111-8111-000000000007',
    'Teacher / Faculty', 'Current Teacher · 1 yr', 'Modern EdTech tools and good bonus', 4,
    4, 5, 4, 5, 4,
    'Digital attendance and grading save hours. Performance bonus paid before Diwali.',
    'Parents expect very fast responses on the school app.',
    'Set official office hours for parent chat replies.',
    true, 12, true, 'approved', '2026-12-01'
  ),
  (
    '22222222-2222-4222-8222-000000000010', '11111111-1111-4111-8111-000000000008',
    'Parent', 'Parent · Grade 5', 'Value for money neighborhood option', 3,
    4, 3, 3, 3, 3,
    'Affordable tuition, convenient location, and caring primary teachers.',
    'Limited extracurricular clubs and crowded classrooms.',
    'Cap section strength at 28 students and add a reading room.',
    true, 6, true, 'approved', '2026-10-30'
  )
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Salary Submissions (23 illustrative sample rows; INR Lakhs / year)
-- ---------------------------------------------------------------------------
INSERT INTO public.salary_submissions (
  id, school_id, role, experience_years, annual_ctc_lakhs, perks, is_sample, status
) VALUES
  ('33333333-3333-4333-8333-000000000001', '11111111-1111-4111-8111-000000000001', 'PRT', 2, 4.80, 'PF, Fee concession', true, 'approved'),
  ('33333333-3333-4333-8333-000000000002', '11111111-1111-4111-8111-000000000001', 'TGT', 5, 7.40, 'PF, Health cover, Annual bonus', true, 'approved'),
  ('33333333-3333-4333-8333-000000000003', '11111111-1111-4111-8111-000000000001', 'PGT', 8, 10.60, 'PF, Health cover, Gratuity', true, 'approved'),
  ('33333333-3333-4333-8333-000000000004', '11111111-1111-4111-8111-000000000002', 'PRT', 3, 6.50, 'IB training, Meals, Medical', true, 'approved'),
  ('33333333-3333-4333-8333-000000000005', '11111111-1111-4111-8111-000000000002', 'TGT', 5, 10.80, 'IB training, Relocation, Bonus', true, 'approved'),
  ('33333333-3333-4333-8333-000000000006', '11111111-1111-4111-8111-000000000002', 'PGT', 7, 14.50, 'Global PD fund, Insurance', true, 'approved'),
  ('33333333-3333-4333-8333-000000000007', '11111111-1111-4111-8111-000000000002', 'Coordinator', 10, 18.00, 'Annual performance bonus', true, 'approved'),
  ('33333333-3333-4333-8333-000000000008', '11111111-1111-4111-8111-000000000003', 'PRT', 2, 3.40, 'PF, Summer paid leave', true, 'approved'),
  ('33333333-3333-4333-8333-000000000009', '11111111-1111-4111-8111-000000000003', 'TGT', 5, 5.20, 'PF, Gratuity', true, 'approved'),
  ('33333333-3333-4333-8333-000000000010', '11111111-1111-4111-8111-000000000003', 'PGT', 9, 7.80, 'PF, Fee waiver for 1 child', true, 'approved'),
  ('33333333-3333-4333-8333-000000000011', '11111111-1111-4111-8111-000000000004', 'PRT', 2, 3.20, 'PF, Transport', true, 'approved'),
  ('33333333-3333-4333-8333-000000000012', '11111111-1111-4111-8111-000000000004', 'TGT', 4, 4.90, 'PF, Diwali bonus', true, 'approved'),
  ('33333333-3333-4333-8333-000000000013', '11111111-1111-4111-8111-000000000004', 'PGT', 7, 6.80, 'PF, Annual increment', true, 'approved'),
  ('33333333-3333-4333-8333-000000000014', '11111111-1111-4111-8111-000000000005', 'TGT', 5, 6.60, 'Health insurance, Flexible CL', true, 'approved'),
  ('33333333-3333-4333-8333-000000000015', '11111111-1111-4111-8111-000000000005', 'Counsellor', 4, 6.20, 'PF, Training budget', true, 'approved'),
  ('33333333-3333-4333-8333-000000000016', '11111111-1111-4111-8111-000000000005', 'Principal', 15, 22.00, 'Car allowance, Bonus', true, 'approved'),
  ('33333333-3333-4333-8333-000000000017', '11111111-1111-4111-8111-000000000006', 'TGT', 4, 5.10, 'Campus housing, Meals', true, 'approved'),
  ('33333333-3333-4333-8333-000000000018', '11111111-1111-4111-8111-000000000006', 'Lab Assistant', 3, 3.00, 'Campus housing', true, 'approved'),
  ('33333333-3333-4333-8333-000000000019', '11111111-1111-4111-8111-000000000007', 'PRT', 2, 5.00, 'PF, Laptop allowance', true, 'approved'),
  ('33333333-3333-4333-8333-000000000020', '11111111-1111-4111-8111-000000000007', 'TGT', 5, 8.20, 'PF, Diwali bonus, Health cover', true, 'approved'),
  ('33333333-3333-4333-8333-000000000021', '11111111-1111-4111-8111-000000000007', 'PGT', 8, 11.40, 'Bonus, Paid upskilling', true, 'approved'),
  ('33333333-3333-4333-8333-000000000022', '11111111-1111-4111-8111-000000000008', 'PRT', 3, 3.60, 'PF', true, 'approved'),
  ('33333333-3333-4333-8333-000000000023', '11111111-1111-4111-8111-000000000008', 'TGT', 6, 5.00, 'PF, Summer leave', true, 'approved')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Interview Experiences (6 illustrative sample rows)
-- ---------------------------------------------------------------------------
INSERT INTO public.interview_submissions (
  id, school_id, role, difficulty, outcome, process_summary, questions_asked, interview_date, is_sample, status
) VALUES
  (
    '44444444-4444-4444-8444-000000000001', '11111111-1111-4111-8111-000000000001',
    'TGT Mathematics', 'Medium', 'Selected',
    '3 rounds: 45-min subject test, 20-min live demo class in Grade 8, and HR/Principal interaction.',
    'How do you engage slow learners during algebra? Demonstrate linear equations with a real-life hook.',
    '2026-11-18', true, 'approved'
  ),
  (
    '44444444-4444-4444-8444-000000000002', '11111111-1111-4111-8111-000000000002',
    'IB DP Physics Teacher', 'Hard', 'Selected',
    'Online pedagogy interview, 30-min inquiry-based demo lesson, and panel discussion with Coordinator.',
    'How would you guide an Internal Assessment with limited lab equipment? What does ATL mean in daily class?',
    '2026-12-03', true, 'approved'
  ),
  (
    '44444444-4444-4444-8444-000000000003', '11111111-1111-4111-8111-000000000003',
    'PGT English', 'Medium', 'Selected',
    'Grammar written round followed by board demo on poetry analysis and Principal interview.',
    'How do you balance board exam formatting with creative writing? Share your classroom management strategy.',
    '2026-10-20', true, 'approved'
  ),
  (
    '44444444-4444-4444-8444-000000000004', '11111111-1111-4111-8111-000000000004',
    'TGT Science', 'Easy', 'Selected',
    'Friendly HOD conversation and 15-minute demo on photosynthesis for Grade 7.',
    'What lab activities can you conduct using low-cost household materials?',
    '2026-11-05', true, 'approved'
  ),
  (
    '44444444-4444-4444-8444-000000000005', '11111111-1111-4111-8111-000000000005',
    'PRT Homeroom', 'Medium', 'Pending',
    'Storytelling demo, written reflection on child psychology, and parent-communication roleplay.',
    'How would you calm an anxious first-day parent? How do you structure differentiated reading groups?',
    '2026-12-14', true, 'approved'
  ),
  (
    '44444444-4444-4444-8444-000000000006', '11111111-1111-4111-8111-000000000007',
    'TGT Computer Science', 'Hard', 'Not Selected',
    'Python coding assessment, project-based demo class, and EdTech integration interview.',
    'Design a 4-week Python mini-project for Class 9. How do you address AI-assisted homework?',
    '2026-11-29', true, 'approved'
  )
ON CONFLICT (id) DO NOTHING;
