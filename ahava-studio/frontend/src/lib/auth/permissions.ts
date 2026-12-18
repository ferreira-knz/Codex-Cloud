import type { StaffRole } from "./access";

// What each role may do in the interface. The database (RLS) enforces the same rules again;
// these only decide which controls are shown.
export const can = {
  editBrokers: (_role: StaffRole) => true,
  deleteBrokers: (role: StaffRole) => role === "owner",
  editGlobalSettings: (role: StaffRole) => role === "owner",
  manageImoviewAccounts: (role: StaffRole) => role === "owner",
  viewUsers: (role: StaffRole) => role === "owner",
  editOwnProfile: (_role: StaffRole) => true,
};
