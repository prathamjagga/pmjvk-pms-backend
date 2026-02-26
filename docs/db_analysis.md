## Tables defined in old schema:

- `action_logs`  
- `all_physical_progress_till_01052025`  
- `an_user_token`  
- `captcha`  
- `cms_banner_img`  
- `cms_categories`  
- `cms_news`  
- `cms_news_events`  
- `cms_news_events_categories`  
- `cms_news_events_comments`  
- `cms_pages`  
- `cms_photos_videos_categories`  
- `cms_photos_videos_galleries`  
- `cms_tags`  
- `cms_users`  
- `current_physical_progress`  
- `darpan_state_wise_data`  
- `darpan_state_wise_data_log`  
- `line_ministry`  
- `localbody_temp`  
- `migrations`  
- `ministry_scheme`

**MSDP‑related:**

- `msdp_activity_log`  
- `msdp_autonomous_district_councils`  
- `msdp_block`  
- `msdp_block_detail`  
- `msdp_budget_head`  
- `msdp_budget_table`  
- `msdp_checkbox_store`  
- `msdp_counter`  
- `msdp_district`  
- `msdp_district_releasefund`  
- `msdp_drop_unit`  
- `msdp_expenditure_details`  
- `msdp_financial_year_details`  
- `msdp_foundation`  
- `msdp_fund_allocation`  
- `msdp_fund_allocation_old`  
- `msdp_fund_management2`  
- `msdp_hq`  
- `msdp_inauguration`  
- `msdp_interest_cfi`  
- `msdp_interest_due_cfi`  
- `msdp_items`  
- `msdp_items_1`  
- `msdp_line_ministry`  
- `msdp_line_ministry_comment`  
- `msdp_local_body_type`  
- `msdp_mother_sanction`  
- `msdp_municipal_corporations`  
- `msdp_organization`  
- `msdp_photos`  
- `msdp_physical_progress`  
- `msdp_physicalreport`  
- `msdp_project_location`  
- `msdp_project_photos`  
- `msdp_projects`  
- `msdp_projectsdetails`  
- `msdp_qpr_upload`  
- `msdp_qpreport`  
- `msdp_release_fund`  
- `msdp_sanction_upload_master`  
- `msdp_sector`  
- `msdp_skill`  
- `msdp_slc_meeting`  
- `msdp_sna_balance`  
- `msdp_sna_balance_monthly`  
- `msdp_sna_fund`  
- `msdp_state`  
- `msdp_state_approval_year`  
- `msdp_state_fund`  
- `msdp_state_performance`  
- `msdp_state_releasefund`  
- `msdp_subdistrict`  
- `msdp_submited_uc_certificate`  
- `msdp_tokens`  
- `msdp_top_ticket_project`  
- `msdp_town`  
- `msdp_uclist`  
- `msdp_upload_images`  
- `msdp_upload_pdffiles`  
- `msdp_uploadqpr`  
- `msdp_urls`  
- `msdp_users`  
- `msdp_utilization`  
- `msdp_utilization_details`  
- `msdps_project`

**Physical progress summaries:**

- `physical_progress_central_till_01052025`  
- `physical_progress_till_01052025`

**PMJVK‑related:**

- `pmjvk_central_upload_document`  
- `pmjvk_description_temp`  
- `pmjvk_ec_upload_master`  
- `pmjvk_field_officer_projects`  
- `pmjvk_field_officers`  
- `pmjvk_financial_year_documents`  
- `pmjvk_legacy_permission`  
- `pmjvk_notification`  
- `pmjvk_pq_project_type`  
- `pmjvk_project_details`  
- `pmjvk_project_other_description`  
- `pmjvk_project_other_details`  
- `pmjvk_project_other_details_backup`  
- `pmjvk_project_unit_comment_education`  
- `pmjvk_project_unit_comment_techinical`  
- `pmjvk_project_unit_details`  
- `pmjvk_project_unit_details_new`  
- `pmjvk_proposal_scrutiny_remarks`  
- `pmjvk_quarter`  
- `pmjvk_quarter_central`  
- `pmjvk_quarter_slc_setting`  
- `pmjvk_quarter_state`  
- `pmjvk_quarter_state_slc`  
- `pmjvk_state_legacy`  
- `pmjvk_state_legacy_project_unit_details`  
- `pmjvk_state_legacy_share_details`  
- `pmjvk_state_share_released_details`  
- `pmjvk_uc_legacy`  
- `pmjvk_uc_legacy_new`  
- `pmjvk_uc_legacy_share_details`  
- `pmjvk_uc_legacy_share_details_new`  
- `pmjvk_uc_reconciliation`  
- `pmjvk_up`  
- `pmjvk_up_infra`  
- `pmjvk_user_permission`  
- `pmjvk_west_bangal_data`

**Reference / lookup & misc:**

- `ref_category`  
- `ref_location_type`  
- `ref_permissions`  
- `ref_roles`  
- `ref_status`  
- `ref_sub_items`

**Scholarship & misc reporting:**

- `scholarship_inspection_action_taken`  
- `scholarship_institute_wise_report`  
- `scholarship_legacy_data`  
- `scholarship_survey_report`  
- `sessions`  
- `state_brief`  
- `state_onepager_remarks`  
- `statistics`

## Tables in previous schema that map with the current tables:

- `msdp_sanction_upload_master`
- `msdp_mother_sanction`
- `msdp_block`
- `msdp_district`
- `line_ministry`
- `cms_users`
- `msdp_physicalreport`
- `action_logs`
- `ministry_scheme`
- `msdp_sector`
- `msdp_state`
- `pmjvk_field_officer_projects`
- `pmjvk_state_share_released_details`
- `pmjvk_pq_project_type`

## Rough Mapping:

- `administrativeSanctions` <-> `msdp_sanction_upload_master`, `msdp_mother_sanction`  
- `areaTypes` <-> `ref_location_type`
- `blocks` <-> `msdp_block`  
- `districts` <-> `msdp_district`  
- `financialYears` <-> (no dedicated previous table)  
- `lineMinisteries` <-> `line_ministry`  
- `landAreaUnits` <-> (no dedicated previous table)  
- `organizationTypes` <-> (no dedicated previous table)  
- `otps` <-> `cms_users` (OTP stored in user table)  
- `projectContactDetails` <-> (inlined in project tables, e.g. `pmjvk_project_details` / `msdp_projects`)  
- `projectLandDetails` <-> (inlined in project tables, e.g. `pmjvk_project_details` / `msdp_projects`)  
- `projectTenderDetails` <-> (not stored in previous schema)  
- `projectFinancialDetails` <-> (no separate table; spread across fund/release/UC tables)  
- `projectFundingPartners` <-> (no separate table; concept spread across share/release tables)  
- `projectMilestones` <-> `msdp_physicalreport`, `action_logs` (approximate)  
- `projectSchemes` <-> `ministry_scheme`  
- `projectTypes` <-> `pmjvk_pq_project_type`  
- `promoterTypes` <-> (no dedicated previous table)  
- `sectors` <-> `msdp_sector`  
- `states` <-> `msdp_state`  
- `tenderStatuses` <-> (no dedicated previous table)  
- `tenderTypes` <-> (no dedicated previous table)  
- `userProjects` <-> `pmjvk_field_officer_projects`  
- `vouchers` <-> `pmjvk_state_share_released_details` (maybe)  
- `voucherApprovals` <-> `pmjvk_state_share_released_details` (no single dedicated approvals table)
- `projects` <-> `pmjvk_project_details` , `pmjvk_project_unit_details` , `pmjvk_project_other_details` 
- `users` <-> `cms_users` , `pmjvk_field_officers`

## Extra Fields in old tables:

#### `administrativeSanctions <-> msdp_sanction_upload_master, msdp_mother_sanction`

- *Extra in old (combined):*
  - `msdp_state_id`
  - `release_date` (date / varchar)
  - `sanction_number`
  - `ifd_number`
  - `ifd_details`
  - `is_deleted`
  - `rel_type`
  - `state`
  - `installment`
  - `allocated_amount`
  - `remarks`
  - `year`
  - `status_release`

---

#### areaTypes <-> (no direct previous table)

- *No specific previous table to diff* (just a guideline to add `created_by` / `updated_by` / `is_active` like other masters).

---

#### blocks <-> msdp_block

- *Extra in old:*
  - `msdp_state_id`
  - `msdp_district_id`
  - `state_code`
  - `disct_code`
  - `block_code`
  - `abp_code`
  - `total_minority_population`
  - `total_miniority_percantage`
  - `muslims_population`
  - `christians_population`
  - `sikhs_population`
  - `buddhists_population`
  - `jains_population`
  - `type`
  - `is_deleted`

---

#### districts <-> msdp_district

- *Extra in old:*
  - `msdp_state_id` (you use `stateId` instead)
  - `disct_code`
  - `disct_code_old`
  - `adp_code`
  - `state_code`
  - `total_minority_population`
  - `muslims_population`
  - `total_miniority_percantage`
  - `christians_population`
  - `sikhs_population`
  - `buddhists_population`
  - `jains_population`
  - `type`

---

#### financialYears <-> (no dedicated previous table)

- *No dedicated previous table to diff.*

---

#### lineMinisteries <-> line_ministry

- *Extra in old:*
  - `created` (string/timestamp‑ish)

---

#### landAreaUnits <-> (no dedicated previous table)

- *No dedicated previous table to diff.*

---

#### organizationTypes <-> (no dedicated previous table)

- *No dedicated previous table to diff.*

---

#### otps <-> cms_users (OTP stored in user table)

---

#### projectContactDetails <-> (inlined in pmjvk_project_details / msdp_projects)

- *No dedicated previous contact table;* contact‑like fields (e.g. `agency_name`, executing department, etc.) were mixed into big project tables, so there’s no clean 1:1 column diff.

---

#### projectLandDetails <-> (inlined in pmjvk_project_details / msdp_projects)

- *No dedicated previous land table;* land/area fields (e.g. `whether_land_available`, `total_area`, etc.) were in project tables; no direct table‑to‑table diff.

---

#### projectTenderDetails <-> (not stored in previous schema)

- *Effectively all current columns are new;* previous schema had no explicit tender table.

---

#### projectFinancialDetails <-> (spread across fund/release/UC tables)

- *Financial fields existed but scattered* (e.g. `state_share`, `central_share`, `total_cost`, release/expenditure/UC columns in many tables); no single prior table for a clean column‑by‑column diff.

---

#### projectFundingPartners <-> (no separate previous table)

- *Concept existed (shares, funders), but not as a table;* no single prior table to diff.

---

#### projectMilestones <-> msdp_physicalreport, action_logs

- *Extra in old msdp_physicalreport:*
  - `projects_unit_id`
  - `address_udise_code`
  - `address`
  - `status_of_work`
  - `status_of_work_completed_percent` (you have `progress` but not this text field)
  - `status_of_work_completed_up_to`
  - `expected_date_of_completion`
  - `reason_for_delay_work`
  - `unit_funtional`
  - `name_of_executing_department`
  - `exp_till_quarter`
  - `state_released`
  - `state_exp`
  - `upload_physicalreport`
  - `no_units`
  - `completed`
  - `is_completed`
  - `work_progress`
  - `is_work_progress`
  - `not_start`
  - `is_not_start`
  - `is_tobedropped`
  - `to_be_dropped`
  - `completed_functional`
  - `is_completed_functional`
  - `actual_status`
  - `Quaterly`
  - `financial_year`
  - `created` (string)
  - `created_at`
  - `updated_at`
- *Extra in old action_logs (vs your milestones):*
  - `user_id`
  - `username`
  - `details` (JSON/text payload)

---

#### projectSchemes <-> ministry_scheme

- *Extra in old:*
  - `line_ministry_id`
  - `created` (string/timestamp‑ish)

---

#### projectTypes <-> pmjvk_pq_project_type

- *Extra in old:*
  - `created_by`
  - `created_at`
  - `is_deleted`

---

#### promoterTypes <-> (no dedicated previous table)

- *No dedicated previous table to diff.*

---

#### sectors <-> msdp_sector

- *Extra in old:*
  - `sector_code` (unless you intentionally fold that into `label`)
  - `Status` (status text)
  - `is_deleted`

---

#### states <-> msdp_state

- *Extra in old:*
  - `state_code`
  - `short_name`
  - `created_by`
  - `created_at`
  - `is_deleted`

---

#### tenderStatuses <-> (no dedicated previous table)

- *No dedicated previous table to diff.*

---

#### tenderTypes <-> (no dedicated previous table)

- *No dedicated previous table to diff.*

---

#### userProjects <-> pmjvk_field_officer_projects

- *Extra in old:*
  - None, really – old has `field_officer_id` and `project_id`; your `userProjects` has `userId`, `projectId`, `status`.  
  - So the only *new* field is your `status`; there are no extra legacy columns beyond the id.

---

#### vouchers <-> pmjvk_state_share_released_details (maybe)

- *Extra in old (beyond amount/sanction‑no–like concepts you already model):*
  - `pmjvk_uc_share_legacy_id`
  - `random_number`
  - `relelase_date` (string duplicate of date)
  - `central_state_deposited_amount`
  - `state_share_government_order_file`
  - `deleted_at`
  - `is_deleted`
  - (Also explicit `created_at` / `updated_at` timestamps; you only store `createdBy` / `updatedBy`.)

---

#### voucherApprovals <-> pmjvk_state_share_released_details (shared source)

- *Old table has no explicit approval‑level columns* like our `level`, `approvedBy`, `remarks`, `actionDate`;  
the extras vs your approval model are the same as above:
  - `pmjvk_uc_share_legacy_id`
  - `random_number`
  - `relelase_date`
  - `central_state_deposited_amount`
  - `state_share_government_order_file`
  - `deleted_at`
  - `is_deleted`
  - raw `created_at` / `updated_at` timestamps.

#### projects <-> pmjvk_project_details, pmjvk_project_unit_details, pmjvk_project_other_details

*From `pmjvk_project_details` (extra vs current `projects`)*:

- `project_id` (legacy external ID; you use `projectUniqueId`)
- `msdp_items_id`
- `ref_sub_items_id`
- `whether_new_project`
- `block_urban`
- `whether_land_available`
- `supporting_document`
- `ref_status_id`
- `ref_status_id_state`
- `ref_status_id_admin`
- `background_note_file`
- `project_justification_file`
- `cost_abstract_dpr_file`
- `deleted_at`
- `is_deleted`

*From `pmjvk_project_unit_details` (all per‑unit fields are effectively “extra” vs your single `projects` row)*:

*Extra fields (high‑level, grouped; all of these concepts don’t exist as columns on `projects`):*

- *Unit & location identifiers / geography:*
  - `unit_id`
  - `pmjvk_uc_legacy_id`
  - `msdp_block_id`
  - `msdp_subdistrict_id`
  - `disctCode`
  - `msdp_autonomous_district_councils_id`
  - `msdp_municipal_corporations_id`
  - `msdp_town_id`
  - `msdp_hq_id`
  - `block_town_name`


- *Per‑unit progress & status:*
  - `no_of_units_completed`
  - `no_of_units_work_in_progress`
  - `no_of_units_not_started`
  - `no_of_units_functional`
  - `no_of_units_completed_not_functional`
  - `no_of_units_work_completed_percentage`
  - `no_of_units_tobedropped`
  - `state_of_work`
  - `expected_date_of_completion` (per unit)
- *Per‑unit costing variants:*
  - `unit_cost` (per unit, again)
  - `proposed_unit_cost_by_state`
  - `proposed_unit_cost_by_pmu`
  - `proposed_unit_cost_by_sc`
  - `proposed_unit_cost_by_moma`
- *Documents (per unit):*
  - `Appendix_two_cetificate`
  - `slc_cetificate`
  - `additional_document`
  - `checklist_document`
  - `project_justification_file`
  - `cost_abstract_file`
  - `dpr_file`
  - `media_gen_plan`
  - `other_central_document`
  - `ministry_recommendation`
  - `check_list_document`
  - `annexure9`
  - `declration_certificate`
  - `land_supporting_document`
- *Per‑unit land & characteristics:*
  - `whether_land_available` (again at unit level)
  - `land_in_possession`
  - `annual_plan`
  - `project_duration` (string)
  - `name_dept_proposing_project` (you have `proposingDeptName` but not per‑unit)
  - `female_centric_projects`
  - `sharing_ratio` (per unit)
- *Remarks / workflow:*
  - `state_remarks`
  - `state_dept_remarks`
  - `moma_remarks`
  - `pmu_remarks`
  - `apprisal_remarks`
  - `sc_remarks`
  - `ref_status_id`
  - `submited_by`
- *Fund‑flow / UC history:*
  - `central_rel_date1_old`, `central_rel_date1`, `financial_year1`, `state_rel_date1`, `uc_pending1`
  - `central_rel_date2_old`, `central_rel_date2`, `financial_year2`, `state_rel_date2`, `uc_pending2`
  - `central_rel_date3_old`, `central_rel_date3`, `financial_year3`, `state_rel_date3`, `uc_pending3`  
  (and further similar fields beyond the snippet)
- *Audit / soft delete:*
  - `created_by`
  - `created_at`
  - `updated_by`
  - `updated_at`
  - `deleted_at`
  - `is_deleted`

*From `pmjvk_project_other_details` (dynamic extra fields):*

- `pmjvk_uc_legacy_id`
- `other_description_title`
- `description` (free‑text, dynamic question/answer)

---

#### users <-> cms_users, pmjvk_field_officers

The current `users` table only has: `Id`, `phoneNumber`, `name`, `isActive`, `profilePath`.

*From `cms_users` (extra vs current `users`)*

- `user_name` (you have `name`, but this is an extra legacy naming field)
- `father_name`
- `gender`
- `medical_college`
- `address`
- `msdp_state_id`
- `msdp_district_id`
- `email`
- `email_verified_at`
- `otp` (you model OTPs in a separate `otps` table now)
- `user_password`
- `remember_token`
- `ref_status_id`
- `ref_roles_id`
- `ref_category_id`
- `created_by`
- `created_at`
- `updated_by`
- `updated_at`
- `date_of_birth`
- `deleted_at`
- `pincode`
- `image` (you have `profilePath` instead; still a different column)
- `user_type`

*From `pmjvk_field_officers` (extra vs current `users`):*

Mapping `name` ↔ `name`, `mobile` ↔ `phoneNumber`. Extra legacy columns:

- `email`
- `designation`
- `msdp_district_id`
- `block_town_name`
- `created_at`
- `updated_at`
- `created_by`
- `updated_by`

