ALTER TABLE member_profile_details ADD COLUMN headline TEXT NOT NULL DEFAULT '';
ALTER TABLE member_profile_details ADD COLUMN pronouns TEXT NOT NULL DEFAULT '';
ALTER TABLE member_profile_details ADD COLUMN profile_category TEXT NOT NULL DEFAULT '';
ALTER TABLE member_profile_details ADD COLUMN profile_fields_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE member_profile_details ADD COLUMN social_links_json TEXT NOT NULL DEFAULT '{}';
