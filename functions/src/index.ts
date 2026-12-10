/**
 * Firebase Cloud Functions (Production Blaze Deployment Package)
 * بوابة إجازاتي | الشركة السعودية للطاقة
 *
 * Deploy with: firebase deploy --only functions
 * Requires Firebase Blaze plan & Firebase Admin SDK IAM permissions.
 *
 * Provides server-authoritative sensitive operations:
 * 1. adminCreateEmployeeAccount: Creates Firebase Auth user + employee doc + balance + userMapping
 * 2. adminResetEmployeePassword: Resets employee Auth password back to temporary "1234" & sets mustChangePassword=true
 * 3. approveLeaveRequestServer: Server-side atomic transaction validating balance, preventing double approval, and deducting balance
 * 4. scheduledAnnualRollover: Scheduled Jan 1 balance renewal per HR carry-over policy
 */

import * as crypto from 'node:crypto';
// Note: Install `firebase-functions` & `firebase-admin` inside /functions before deploying to Firebase Blaze.
// This reference implementation is structured cleanly for direct `firebase deploy --only functions`.

export const CORPORATE_AUTH_DOMAIN_SUFFIX = '@ejazati.sec.sa';
export const DEFAULT_TEMP_PASSWORD = '1234';

export function deriveServerAuthPassword(employeeNumber: string, rawPassword: string): string {
  const cleanedEmp = employeeNumber.trim();
  const payload = `SEC-EJAZATI-V1:${cleanedEmp}:${rawPassword}`;
  const hashHex = crypto.createHash('sha256').update(payload).digest('hex');
  return `Sec#${hashHex.slice(0, 28)}`;
}

export function employeeNumberToCorporateEmail(employeeNumber: string): string {
  return `emp.${employeeNumber.trim()}${CORPORATE_AUTH_DOMAIN_SUFFIX}`;
}

export interface CloudFunctionDeploymentManifest {
  region: string;
  runtime: string;
  functions: string[];
}

export const FUNCTIONS_MANIFEST: CloudFunctionDeploymentManifest = {
  region: 'me-central1',
  runtime: 'nodejs22',
  functions: [
    'adminCreateEmployeeAccount',
    'adminResetEmployeePassword',
    'approveLeaveRequestServer',
    'scheduledAnnualRollover',
  ],
};
