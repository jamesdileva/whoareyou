import type { Claim, PersonaProfile } from "../lib/inference/schema";

/**
 * Renders a PersonaProfile with claims discipline (AGENTS.md):
 * confidence + evidence on every claim, inferred vs stated labelled,
 * nulls shown as "insufficient evidence" — never hidden, never invented.
 */

function ClaimRow({ label, claim }: { label: string; claim: Claim<string> | Claim<string[]> | null }) {
  if (claim === null) {
    return (
      <li>
        <strong>{label}:</strong> <span className="muted">— insufficient evidence</span>
      </li>
    );
  }
  const value = Array.isArray(claim.value) ? claim.value.join(", ") : claim.value;
  return (
    <li>
      <strong>{label}:</strong> {value}{" "}
      <span className="badge">{claim.basis}</span>{" "}
      <span className="muted">confidence {Math.round(claim.confidence * 100)}%</span>
      <br />
      <span className="muted">Evidence: {claim.evidence.join(" · ")}</span>
    </li>
  );
}

export default function ProfileView({
  profile,
  footer,
}: {
  profile: PersonaProfile;
  footer?: string;
}) {
  return (
    <div>
      {profile.summary && <p>{profile.summary}</p>}
      <h4>Demographics (inferred unless labelled stated)</h4>
      <ul>
        <ClaimRow label="Age range" claim={profile.demographics.ageRange} />
        <ClaimRow label="Income tier" claim={profile.demographics.incomeTier} />
        <ClaimRow label="Education" claim={profile.demographics.education} />
        <ClaimRow label="Occupation" claim={profile.demographics.occupation} />
        <ClaimRow label="Household" claim={profile.demographics.household} />
      </ul>
      <h4>Psychographics</h4>
      <ul>
        <ClaimRow label="Hobbies" claim={profile.psychographics.hobbies} />
        <ClaimRow label="Tech savviness" claim={profile.psychographics.techSavviness} />
        <ClaimRow label="Media habits" claim={profile.psychographics.mediaHabits} />
      </ul>
      <h4>Commercial / IAB segments</h4>
      <ul>
        <ClaimRow label="IAB segments" claim={profile.commercial.iabSegments} />
        <ClaimRow label="In-market now" claim={profile.commercial.inMarket} />
        <ClaimRow label="Value tier" claim={profile.commercial.valueTier} />
      </ul>
      {profile.anomalies.length > 0 && (
        <>
          <h4>Anomalies & surprising inferences</h4>
          <ul>
            {profile.anomalies.map((a) => (
              <li key={a.text}>
                {a.text}
                <br />
                <span className="muted">Evidence: {a.evidence.join(" · ")}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {footer && <p className="muted">{footer}</p>}
    </div>
  );
}
