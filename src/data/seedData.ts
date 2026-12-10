export const WORK_GROUPS = ['UDS', 'SAB', 'الفواتير'] as const;
export type WorkGroup = (typeof WORK_GROUPS)[number];

export interface SeedEmployeeSpec {
  id: string;
  employeeNumber: string;
  fullName: string;
  jobTitle: string;
  workGroup: WorkGroup;
}

export const DEFAULT_DEPARTMENT_ID = 'dept-operations-01';
export const DIRECT_MANAGER_ADMIN_ID = 'emp-100889';

export const DIRECT_MANAGER_ADMIN = {
  id: DIRECT_MANAGER_ADMIN_ID,
  employeeNumber: '100889',
  fullName: 'المعتز ابوطالب',
  jobTitle: 'رئيس قسم استلام الاصول',
  role: 'admin' as const,
};

export const INITIAL_DEPARTMENTS = [
  {
    id: DEFAULT_DEPARTMENT_ID,
    nameAr: 'استلام الاصول',
    nameEn: 'Asset Receiving',
    code: 'AST-RCV-01',
    managerEmployeeId: DIRECT_MANAGER_ADMIN_ID,
    isActive: true,
  },
];

/**
 * Exact 9 employees specified in the Saudi Energy Master Prompt,
 * reporting directly to Al-Moataz Abu Talib (100889).
 */
export const INITIAL_NINE_EMPLOYEES: SeedEmployeeSpec[] = [
  { id: 'emp-1077825980', employeeNumber: '1077825980', fullName: 'عبدالرحمن حمود آل عقيل', jobTitle: 'أخصائي عمليات أول', workGroup: 'SAB' },
  { id: 'emp-1102794680', employeeNumber: '1102794680', fullName: 'ريان احمد نمري', jobTitle: 'مهندس عمليات', workGroup: 'UDS' },
  { id: 'emp-1093540407', employeeNumber: '1093540407', fullName: 'أحمد ماجد صائغ', jobTitle: 'مهندس نظم طاقة', workGroup: 'UDS' },
  { id: 'emp-1087282826', employeeNumber: '1087282826', fullName: 'خالد علي الحازمي', jobTitle: 'فني تشغيل أول', workGroup: 'UDS' },
  { id: 'emp-1101833679', employeeNumber: '1101833679', fullName: 'إبراهيم علي حكمي', jobTitle: 'مهندس صيانة وقائية', workGroup: 'SAB' },
  { id: 'emp-1109735108', employeeNumber: '1109735108', fullName: 'خالد مجلي كريري', jobTitle: 'أخصائي سلامة تشغيلية', workGroup: 'SAB' },
  { id: 'emp-1107106401', employeeNumber: '1107106401', fullName: 'علي احمد الغريب', jobTitle: 'محلل بيانات تشغيل', workGroup: 'SAB' },
  { id: 'emp-1091959393', employeeNumber: '1091959393', fullName: 'محمد احمد مسلماني', jobTitle: 'مهندس جودة واعتمادية', workGroup: 'الفواتير' },
  { id: 'emp-1079857098', employeeNumber: '1079857098', fullName: 'عبدالعزيز هاشم صيقل', jobTitle: 'منسق عمليات فنية', workGroup: 'الفواتير' },
];

export const INITIAL_LEAVE_TYPES = [
  {
    id: 'lt-annual',
    nameAr: 'إجازة سنوية',
    nameEn: 'Annual Leave',
    code: 'ANNUAL',
    deductsFromAnnual: true,
    requiresAttachment: false,
    maxDaysPerRequest: 30,
    isActive: true,
  },
  {
    id: 'lt-sick',
    nameAr: 'إجازة مرضية',
    nameEn: 'Sick Leave',
    code: 'SICK',
    deductsFromAnnual: false,
    requiresAttachment: true,
    maxDaysPerRequest: 30,
    isActive: true,
  },
  {
    id: 'lt-emergency',
    nameAr: 'إجازة اضطرارية',
    nameEn: 'Emergency Leave',
    code: 'EMERGENCY',
    deductsFromAnnual: false,
    requiresAttachment: false,
    maxDaysPerRequest: 5,
    isActive: true,
  },
  {
    id: 'lt-marriage',
    nameAr: 'إجازة زواج',
    nameEn: 'Marriage Leave',
    code: 'MARRIAGE',
    deductsFromAnnual: false,
    requiresAttachment: true,
    maxDaysPerRequest: 5,
    isActive: true,
  },
  {
    id: 'lt-bereavement',
    nameAr: 'إجازة وفاة',
    nameEn: 'Bereavement Leave',
    code: 'BEREAVEMENT',
    deductsFromAnnual: false,
    requiresAttachment: true,
    maxDaysPerRequest: 5,
    isActive: true,
  },
  {
    id: 'lt-hajj',
    nameAr: 'إجازة حج',
    nameEn: 'Hajj Leave',
    code: 'HAJJ',
    deductsFromAnnual: false,
    requiresAttachment: true,
    maxDaysPerRequest: 15,
    isActive: true,
  },
];

export const INITIAL_HOLIDAYS_2026 = [
  {
    id: 'hol-2026-founding',
    nameAr: 'إجازة يوم التأسيس',
    startDate: '2026-02-22',
    endDate: '2026-02-22',
    year: 2026,
    excludeFromDeduction: true,
  },
  {
    id: 'hol-2026-fitr',
    nameAr: 'إجازة عيد الفطر المبارك',
    startDate: '2026-03-19',
    endDate: '2026-03-23',
    year: 2026,
    excludeFromDeduction: true,
  },
  {
    id: 'hol-2026-adha',
    nameAr: 'إجازة عيد الأضحى المبارك',
    startDate: '2026-05-26',
    endDate: '2026-05-30',
    year: 2026,
    excludeFromDeduction: true,
  },
  {
    id: 'hol-2026-national',
    nameAr: 'إجازة اليوم الوطني السعودي',
    startDate: '2026-09-23',
    endDate: '2026-09-23',
    year: 2026,
    excludeFromDeduction: true,
  },
];

export const DEFAULT_SYSTEM_SETTINGS = {
  organizationNameAr: 'الشركة السعودية للطاقة',
  defaultAnnualEntitlement: 30,
  activeYear: 2026,
  allowCarryOver: false,
  maxCarryOverDays: 10,
  weekendDays: [5, 6], // Friday & Saturday
  includeWeekendsInAnnual: true,
  excludeOfficialHolidays: false,
  allowOverlappingDepartmentLeaves: true,
  maxConcurrentDepartmentLeaves: 3,
  notificationsEnabled: true,
  seeded: false,
};
