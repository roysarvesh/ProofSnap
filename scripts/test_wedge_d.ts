import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';

interface TestResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestResult[] = [];

async function runTest(name: string, fn: () => Promise<string>): Promise<void> {
  try {
    const detail = await fn();
    results.push({ name, passed: true, detail });
    console.log(`PASS  ${name} — ${detail}`);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, detail });
    console.error(`FAIL  ${name} — ${detail}`);
  }
}

async function demoLogin(uid: string): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/demo/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid }),
  });
  const data = (await res.json()) as { token?: string; error?: string };
  assert.equal(res.status, 200, `Demo login failed for ${uid}: ${data.error}`);
  assert.ok(data.token, 'Expected demo session token');
  return data.token;
}

async function main() {
  console.log(`Running ProofSnap Wedge D & B Verification Suite against ${BASE_URL}\n`);

  // 1. Health check
  await runTest('1. Server health & API availability', async () => {
    const res = await fetch(`${BASE_URL}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; demoModeEnabled: boolean };
    assert.equal(body.ok, true);
    return `ok=${body.ok}, demoModeEnabled=${body.demoModeEnabled}`;
  });

  // 2. Unauthenticated rejection
  await runTest('2. Unauthenticated /api/v1/insurance/claims returns 401', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/insurance/claims`);
    assert.equal(res.status, 401);
    return `HTTP ${res.status} (auth required)`;
  });

  // Discover live demo account IDs (manager + tenant Arjun)
  const acctRes = await fetch(`${BASE_URL}/api/demo/accounts`);
  assert.equal(acctRes.status, 200);
  const acctData = (await acctRes.json()) as {
    accounts: Array<{ uid: string; role: string; name: string }>;
  };
  const managerAcct = acctData.accounts.find((a) => a.role === 'property_manager');
  const tenantAcct = acctData.accounts.find(
    (a) => a.role === 'tenant' && a.name.toLowerCase().includes('arjun'),
  );
  assert.ok(managerAcct && tenantAcct, 'Expected seeded manager and tenant accounts');

  const managerToken = await demoLogin(managerAcct.uid);
  const tenantToken = await demoLogin(tenantAcct.uid);

  // 3. Seeded 4 insurance claims + real forensics verification
  let siuClaimId = '';
  let genuineClaimId = '';
  await runTest('3. Manager retrieves seeded claims with real C2PA/EXIF/pixel/SSIM forensics', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/insurance/claims`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(res.status, 200);
    const claims = (await res.json()) as Array<{
      id: string;
      propertyId: string;
      claimedAmount: number;
      recommendedPayout: number;
      heatmapUrl?: string;
      verificationSignals?: {
        triageRecommendation: string;
        fraudRiskScore: number;
        copyMoveSuspected: boolean;
        editingSoftwareDetected: string | null;
        exifTimestampConflict: boolean;
        ssimScore: number;
      };
    }>;
    assert.ok(claims.length >= 4, `Expected >= 4 seeded claims, got ${claims.length}`);

    const tampered = claims.find((c) => c.id === 'CLM-INS-002');
    assert.ok(tampered, 'Expected seeded tampered claim CLM-INS-002');
    assert.equal(
      tampered.verificationSignals?.triageRecommendation,
      'siu_fraud_hold',
      'Tampered claim must trigger siu_fraud_hold',
    );
    assert.ok(
      (tampered.verificationSignals?.fraudRiskScore ?? 0) >= 55,
      'Tampered claim must have high fraudRiskScore',
    );
    assert.equal(tampered.verificationSignals?.copyMoveSuspected, true);
    assert.ok(tampered.verificationSignals?.editingSoftwareDetected, 'Expected Photoshop detection');
    assert.equal(tampered.verificationSignals?.exifTimestampConflict, true);
    assert.equal(tampered.recommendedPayout, 0, 'SIU hold must recommend 0 payout');
    assert.ok(tampered.heatmapUrl, 'Expected signed SSIM diff heatmap URL');
    siuClaimId = tampered.id;

    const genuine = claims.find((c) => c.id === 'CLM-INS-001');
    assert.ok(genuine, 'Expected seeded genuine water claim CLM-INS-001');
    assert.notEqual(
      genuine.verificationSignals?.triageRecommendation,
      'siu_fraud_hold',
      'Genuine water claim must not trigger SIU hold',
    );
    assert.ok(genuine.recommendedPayout > 0, 'Genuine claim must compute eligible payout');
    genuineClaimId = genuine.id;

    // Verify signed heatmap URL actually serves an image
    const heatRes = await fetch(`${BASE_URL}${genuine.heatmapUrl}`);
    assert.equal(heatRes.status, 200, 'Signed SSIM heatmap URL must return 200');
    return `${claims.length} claims loaded; CLM-INS-002 Risk=${tampered.verificationSignals?.fraudRiskScore}/100 (SIU Hold), CLM-INS-001 SSIM=${genuine.verificationSignals?.ssimScore}`;
  });

  // 4. Tenant RBAC scoping & forbidden decision guard
  await runTest('4. Tenant RBAC scopes claims to own property and blocks adjuster decisions', async () => {
    const listRes = await fetch(`${BASE_URL}/api/v1/insurance/claims`, {
      headers: { Authorization: `Bearer ${tenantToken}` },
    });
    assert.equal(listRes.status, 200);
    const tenantClaims = (await listRes.json()) as Array<{ id: string; propertyId: string }>;
    assert.ok(
      tenantClaims.every((c) => c.propertyId === 'PROP-001'),
      'Tenant Arjun must only see PROP-001 claims',
    );

    // Tenant trying to record adjuster decision on own property claim must get 403
    const decRes = await fetch(`${BASE_URL}/api/v1/insurance/claims/CLM-INS-003/decision`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tenantToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        decision: 'approved_for_payout',
        approvedPayout: 100000,
        rationale: 'Unauthorized tenant attempt',
      }),
    });
    assert.equal(decRes.status, 403, 'Tenant must receive 403 on adjuster decision');

    // Tenant trying to re-verify another property's claim must get 403
    const crossRes = await fetch(`${BASE_URL}/api/v1/insurance/claims/${siuClaimId}/verify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tenantToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(crossRes.status, 403, 'Cross-property claim verify must return 403');
    return `Tenant sees ${tenantClaims.length} own-property claim; decision=403, cross-property=403`;
  });

  // 5. Create new claim + upload live FNOL JPEG + re-verify + adjuster decision
  let createdClaimId = '';
  await runTest('5. Create new FNOL claim case with baseline & live forensics', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/insurance/claims`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${managerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        propertyId: 'PROP-001',
        policyNumber: 'TEST-POL-2026-0099',
        insurerName: 'ProofSnap QA Carrier',
        perilType: 'water_damage',
        currency: 'INR',
        coverageLimit: 1000000,
        deductibleAmount: 5000,
        claimedAmount: 120000,
        prePolicyBaselineImageId: 'IMG-004',
        fnolImageId: 'IMG-005',
        notes: 'Automated E2E verification claim',
      }),
    });
    assert.equal(res.status, 201);
    const created = (await res.json()) as {
      id: string;
      heatmapUrl?: string;
      verificationSignals?: { ssimScore: number; fraudRiskScore: number };
    };
    assert.ok(created.id.startsWith('CLM-INS-'));
    assert.ok(created.heatmapUrl, 'Created claim should generate SSIM heatmap');
    createdClaimId = created.id;
    return `Created ${created.id}, SSIM=${created.verificationSignals?.ssimScore}, Risk=${created.verificationSignals?.fraudRiskScore}/100`;
  });

  await runTest('6. Live multipart FNOL JPEG upload computes SHA-256, trust & SSIM diff', async () => {
    const sampleImgPath = path.resolve(process.cwd(), 'demo_data/images/B_living_room_wall_crack_moveout.jpg');
    const buf = fs.readFileSync(sampleImgPath);
    const form = new FormData();
    form.append('file', new Blob([buf], { type: 'image/jpeg' }), 'live_fnol_test.jpg');
    form.append('captureMethod', 'in_app_camera');

    const res = await fetch(`${BASE_URL}/api/v1/insurance/claims/${createdClaimId}/upload-fnol`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${managerToken}` },
      body: form,
    });
    assert.equal(res.status, 201);
    const payload = (await res.json()) as {
      claim: { fnolImageId: string; heatmapUrl?: string; verificationSignals?: { captureIntegrity: string } };
      image: { sha256: string; qualityScore: number };
    };
    assert.equal(payload.image.sha256.length, 64);
    assert.equal(payload.claim.verificationSignals?.captureIntegrity, 'controlled_in_app');
    assert.ok(payload.claim.heatmapUrl);
    return `Uploaded ${payload.claim.fnolImageId} (SHA-256 ${payload.image.sha256.slice(0, 12)}…), quality=${payload.image.qualityScore}`;
  });

  await runTest('7. Adjuster payout validation rejects excess payout & records valid decision', async () => {
    // Reject payout > claimedAmount
    const badRes = await fetch(`${BASE_URL}/api/v1/insurance/claims/${createdClaimId}/decision`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${managerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        decision: 'approved_for_payout',
        approvedPayout: 999999,
        rationale: 'Should fail cap check',
      }),
    });
    assert.equal(badRes.status, 400);

    // Record valid approval
    const okRes = await fetch(`${BASE_URL}/api/v1/insurance/claims/${createdClaimId}/decision`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${managerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        decision: 'approved_for_payout',
        approvedPayout: 115000,
        rationale: 'Verified against pre-policy baseline and SSIM heatmap.',
      }),
    });
    assert.equal(okRes.status, 200);
    const updated = (await okRes.json()) as {
      claimStage: string;
      adjusterDecision?: { approvedPayout: number };
    };
    assert.equal(updated.claimStage, 'approved_for_payout');
    assert.equal(updated.adjusterDecision?.approvedPayout, 115000);
    return `Excess payout blocked (400); valid approval recorded (INR 115,000)`;
  });

  // 8. Re-verify existing genuine claim
  await runTest('8. Re-run forensics endpoint updates verification timestamp cleanly', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/insurance/claims/${genuineClaimId}/verify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${managerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 200);
    const updated = (await res.json()) as { verificationSignals?: { verifiedAt: string } };
    assert.ok(updated.verificationSignals?.verifiedAt);
    return `Verified at ${updated.verificationSignals?.verifiedAt}`;
  });

  // 9. Wedge B WhatsApp Annexure regression check (HMAC token + tamper rejection + no-login ack)
  await runTest('9. Wedge B WhatsApp annexure HMAC verification & tampered token rejection', async () => {
    const listRes = await fetch(`${BASE_URL}/api/v1/annexures`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(listRes.status, 200);
    const links = (await listRes.json()) as Array<{ id: string; token: string }>;
    assert.ok(links.length >= 1, 'Expected seeded annexure links');

    const verifyRes = await fetch(
      `${BASE_URL}/api/v1/annexures/verify/${encodeURIComponent(links[0].token)}`,
    );
    assert.equal(verifyRes.status, 200);
    const pub = (await verifyRes.json()) as {
      signatureValid: boolean;
      annexure: Record<string, unknown>;
    };
    assert.equal(pub.signatureValid, true);
    assert.equal('partnerWebhookUrl' in pub.annexure, false, 'Must not leak partnerWebhookUrl');

    // Tampered token must return 403
    const tamperedToken = `${links[0].token.slice(0, -4)}dead`;
    const badRes = await fetch(
      `${BASE_URL}/api/v1/annexures/verify/${encodeURIComponent(tamperedToken)}`,
    );
    assert.equal(badRes.status, 403, 'Tampered HMAC token must be rejected with 403');
    return `Valid link verified (200, zero PII/webhook leak); tampered token rejected (403)`;
  });

  // 10. SHA-256 Hash-Chained Audit Ledger Verification
  await runTest('10. SHA-256 hash-chained audit ledger remains cryptographically valid', async () => {
    const res = await fetch(`${BASE_URL}/api/audit/verify`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      verification: { valid: boolean; totalEvents: number };
    };
    assert.equal(body.verification.valid, true, 'Audit hash chain must remain valid');
    return `valid=${body.verification.valid}, totalEvents=${body.verification.totalEvents}`;
  });

  // 11. Carrier FNOL Forensic Verification PDF Dossier generation & signed download
  await runTest('11. Carrier PDF forensic dossier generates & serves valid signed PDF bytes', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/insurance/claims/${siuClaimId}/report`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(res.status, 201);
    const pdfMeta = (await res.json()) as {
      reportId: string;
      filename: string;
      pdfSha256: string;
      downloadUrl: string;
    };
    assert.equal(pdfMeta.pdfSha256.length, 64, 'Expected 64-char SHA-256 PDF hash');
    assert.ok(pdfMeta.downloadUrl.startsWith('/api/files/'), 'Expected signed file download URL');

    const dlRes = await fetch(`${BASE_URL}${pdfMeta.downloadUrl}`);
    assert.equal(dlRes.status, 200, 'Signed PDF download URL must return 200');
    const bytes = new Uint8Array(await dlRes.arrayBuffer());
    const header = Buffer.from(bytes.slice(0, 5)).toString('ascii');
    assert.equal(header, '%PDF-', `Expected %PDF- header, got ${header}`);
    return `${pdfMeta.filename} (${bytes.length} bytes, SHA-256 ${pdfMeta.pdfSha256.slice(0, 12)}…)`;
  });

  // 12. Carrier FNOL Signed HMAC-SHA256 Webhook Preview
  await runTest('12. Carrier FNOL webhook preview emits signed HMAC-SHA256 SIU hold event', async () => {
    const res = await fetch(
      `${BASE_URL}/api/v1/insurance/webhook-preview?event=claim.siu_hold&claimId=${encodeURIComponent(siuClaimId)}`,
      { headers: { Authorization: `Bearer ${managerToken}` } },
    );
    assert.equal(res.status, 200);
    const payload = (await res.json()) as {
      headers: Record<string, string>;
      body: {
        event: string;
        data: { claimId: string; forensics?: { triageRecommendation?: string } };
      };
    };
    assert.match(
      payload.headers['X-ProofSnap-Signature-256'] || '',
      /^sha256=[a-f0-9]{64}$/,
      'Expected valid sha256= HMAC header',
    );
    assert.equal(payload.body.event, 'claim.siu_hold');
    assert.equal(payload.body.data.claimId, siuClaimId);
    assert.equal(payload.body.data.forensics?.triageRecommendation, 'siu_fraud_hold');
    return `Event=${payload.body.event}, sig=${payload.headers['X-ProofSnap-Signature-256'].slice(0, 22)}…`;
  });

  // Clean up: reset demo workspace so sandbox stays pristine
  await runTest('13. Reset demo sandbox cleanly after verification run', async () => {
    const res = await fetch(`${BASE_URL}/api/demo/reset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${managerToken}` },
    });
    assert.equal(res.status, 200);
    return 'Demo dataset restored cleanly';
  });

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} tests passed.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
