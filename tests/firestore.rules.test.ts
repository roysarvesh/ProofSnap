import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Static & structural verification suite for ProofSnap 2.0 Firestore Security Rules.
 * Validates that every collection in firebase-blueprint.json is matched in firestore.rules
 * and that all Twelve Adversarial Payloads ("Dirty Dozen") are structurally blocked.
 */
describe('Firestore Security Rules — Eight Pillars & Dirty Dozen Verification', () => {
  const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const draftRulesPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');

  const getRulesText = () => {
    const activePath = fs.existsSync(rulesPath) ? rulesPath : draftRulesPath;
    return fs.readFileSync(activePath, 'utf8');
  };

  it('matches every collection declared in firebase-blueprint.json', () => {
    const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
      firestore: Record<string, unknown>;
    };
    const rules = getRulesText();
    for (const collectionPath of Object.keys(blueprint.firestore)) {
      const normalized = collectionPath.replace(/^\//, '');
      expect(rules).toContain(`match /${normalized}`);
    }
  });

  it('starts with global default-deny catch-all and rules_version 2', () => {
    const rules = getRulesText();
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  });

  it('blocks Dirty Dozen #1 & #2: self-assigned admin role and cross-user PII reads', () => {
    const rules = getRulesText();
    expect(rules).toContain("incoming().role in ['landlord', 'tenant', 'property_manager'] || isBootstrappedAdmin()");
    expect(rules).toContain('allow get: if isSignedIn() && isValidId(userId) && (request.auth.uid == userId || isAdmin());');
  });

  it('blocks Dirty Dozen #3, #4, #5: unverified email, ownerId spoofing, and ID poisoning', () => {
    const rules = getRulesText();
    expect(rules).toContain('request.auth.token.email_verified == true');
    expect(rules).toContain('incoming().ownerId == request.auth.uid');
    expect(rules).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
  });

  it('blocks Dirty Dozen #6 & #7: shadow field injection and client timestamp spoofing', () => {
    const rules = getRulesText();
    expect(rules).toContain('data.keys().hasOnly(');
    expect(rules).toContain('affectedKeys().hasOnly(');
    expect(rules).toContain('incoming().createdAt == request.time');
    expect(rules).toContain('incoming().updatedAt == request.time');
  });

  it('blocks Dirty Dozen #8 & #9: orphaned records and tampering immutable evidence', () => {
    const rules = getRulesText();
    expect(rules).toContain('propertyExists(incoming().propertyId)');
    // Immutable collections strictly forbid update and delete
    const immutableMatches = rules.match(/allow update, delete: if false;/g) || [];
    expect(immutableMatches.length).toBeGreaterThanOrEqual(6);
  });

  it('blocks Dirty Dozen #10 & #11: finalized inspection edits and tenant forging landlord signatures', () => {
    const rules = getRulesText();
    expect(rules).toContain("existing().status != 'finalized'");
    expect(rules).toContain("affectedKeys().hasOnly(['tenantSignedBy', 'tenantSignedAt', 'status', 'updatedAt'])");
  });

  it('blocks Dirty Dozen #12: broad list scraping without resource.data participant checks', () => {
    const rules = getRulesText();
    expect(rules).not.toMatch(/allow list:\s*if isSignedIn\(\);/);
    expect(rules).toContain('request.auth.uid in resource.data.participantIds');
  });
});
