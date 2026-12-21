import { seedCompleteDemoDataset } from '../server/demo/demoSeedEngine';

async function main() {
  console.log('Seeding ProofSnap 2.0 Demo Dataset into demo_data/ ...');
  const state = await seedCompleteDemoDataset();
  console.log(
    `Done: ${state.users.length} demo accounts, ${state.properties.length} properties, ${state.rooms.length} rooms, ${state.inspections.length} inspections, ${state.images.length} images, ${state.findings.length} findings, ${state.reports.length} sample PDF reports, ${state.auditLogs.length} hash-chained audit events (valid=${state.auditVerification.valid}).`,
  );
}

main().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
