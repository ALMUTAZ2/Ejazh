import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Security Rules Contract Verification for the "Dirty Dozen" Attack Payloads
 * defined in security_spec.md.
 */
describe('Firestore Security Rules — Dirty Dozen Hardening Verification', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
  const blueprintText = fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8');
  const blueprint = JSON.parse(blueprintText);

  it('enforces global default-deny safety net and rules_version 2', () => {
    expect(rulesText).toContain("rules_version = '2';");
    expect(rulesText).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    const collections = Object.keys(blueprint.firestore).map((p) => p.split('/')[1]);
    for (const col of collections) {
      expect(rulesText).toContain(`match /${col}/`);
    }
  });

  it('blocks email spoofing on bootstrapped admin check', () => {
    expect(rulesText).toContain('request.auth.token.email_verified == true');
  });

  it('enforces strict hasAll + hasOnly validation blueprints (Shadow Update / Ghost Field protection)', () => {
    const blueprintHelpers = [
      'isValidDepartment',
      'isValidEmployee',
      'isValidUserMapping',
      'isValidLeaveBalance',
      'isValidLeaveRequest',
      'isValidLeaveType',
      'isValidHoliday',
      'isValidNotification',
      'isValidAuditLog',
      'isValidSystemSettings',
    ];
    for (const fn of blueprintHelpers) {
      expect(rulesText).toContain(`function ${fn}(data)`);
    }
    expect((rulesText.match(/\.keys\(\)\.hasOnly\(/g) || []).length).toBeGreaterThanOrEqual(10);
  });

  it('enforces path ID hardening, server timestamps, and immutable audit logs', () => {
    expect(rulesText).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rulesText).toContain('incoming().createdAt == request.time');
    expect(rulesText).toContain('incoming().updatedAt == request.time');
    expect(rulesText).toMatch(/match \/auditLogs\/\{logId\}[\s\S]*allow update, delete: if false;/);
  });

  it('enforces balance mathematical invariant and terminal leave state locking', () => {
    expect(rulesText).toContain(
      'data.remainingDays == (data.annualEntitlement + data.carriedOverDays - data.usedDays)'
    );
    expect(rulesText).toContain("existing().status == 'pending'");
    expect(rulesText).toContain('existing().employeeId != currentEmpId()');
  });
});
