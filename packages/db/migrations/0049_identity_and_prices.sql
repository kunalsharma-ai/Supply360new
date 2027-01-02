CREATE TABLE "identity_states" (
	"issuer" text NOT NULL,
	"sub" text NOT NULL,
	"active" boolean NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "identity_states_issuer_sub_pk" PRIMARY KEY("issuer","sub")
);
--> statement-breakpoint
CREATE TABLE "oidc_attempts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"browser_hash" text NOT NULL,
	"state" text NOT NULL,
	"nonce" text NOT NULL,
	"verifier" text NOT NULL,
	"button" text,
	"purpose" text DEFAULT 'enter' NOT NULL,
	"return_to" text,
	"identity" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "oidc_attempts_browser_hash_unique" UNIQUE("browser_hash")
);
--> statement-breakpoint
CREATE TABLE "oidc_sign_ins" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"email" text,
	"button" text,
	"result" text NOT NULL,
	"detail" text
);
--> statement-breakpoint
CREATE TABLE "price_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"number" integer GENERATED ALWAYS AS IDENTITY (sequence name "price_requests_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1001 CACHE 1),
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"details" text NOT NULL,
	"countries" text[] NOT NULL,
	"completes" integer NOT NULL,
	"minutes" integer NOT NULL,
	"needed_by" date,
	"status" text DEFAULT 'asked' NOT NULL,
	"price" numeric(14, 2),
	"currency" text,
	"team_note" text,
	"valid_until" date,
	"priced_at" timestamp with time zone,
	"client_note" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_requests_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "user_identities" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"issuer" text NOT NULL,
	"sub" text NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "oidc_issuer" text;--> statement-breakpoint
ALTER TABLE "access_requests" ADD COLUMN "oidc_sub" text;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "price_text" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "points" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "highlighted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "oidc_sid" text;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "oidc_id_token" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "own_password" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "price_requests" ADD CONSTRAINT "price_requests_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_requests" ADD CONSTRAINT "price_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_identities" ADD CONSTRAINT "user_identities_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_identities" ADD CONSTRAINT "user_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "oidc_sign_ins_at" ON "oidc_sign_ins" USING btree ("at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "price_requests_updated" ON "price_requests" USING btree ("tenant_id","updated_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "user_identities_person" ON "user_identities" USING btree ("tenant_id","issuer","sub");--> statement-breakpoint
CREATE UNIQUE INDEX "user_identities_user" ON "user_identities" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "user_identities_sub" ON "user_identities" USING btree ("issuer","sub");--> statement-breakpoint
-- The Sampledge account of a person (docs/console.md). The app's role keeps to its own workspace: it links, unlinks and
-- reads whether the person is suspended everywhere, and cannot lift that.
GRANT SELECT, INSERT (tenant_id, user_id, issuer, sub), DELETE ON user_identities TO s360_app;--> statement-breakpoint
GRANT SELECT, INSERT (tenant_id, user_id, issuer, sub), UPDATE (blocked) ON user_identities TO s360_console;--> statement-breakpoint
ALTER TABLE user_identities ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE user_identities FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON user_identities USING (tenant_id = (SELECT app_tenant_id())) WITH CHECK (tenant_id = (SELECT app_tenant_id()));--> statement-breakpoint
CREATE POLICY console_access ON user_identities TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
GRANT SELECT (email_confirmed_at), INSERT (email_confirmed_at, own_password) ON users TO s360_console;--> statement-breakpoint
GRANT SELECT (oidc_sid) ON sessions TO s360_console;--> statement-breakpoint
-- Of the requests for an account, the Console's role sees only whether an address was confirmed.
GRANT SELECT (tenant_id, email, status, email_verified_at) ON access_requests TO s360_console;--> statement-breakpoint
CREATE POLICY console_access ON access_requests FOR SELECT TO s360_console USING (true);--> statement-breakpoint
-- Before somebody is known there is no workspace, so these belong to the Console's role alone.
GRANT SELECT, INSERT, DELETE ON oidc_attempts, oidc_sign_ins TO s360_console;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON identity_states TO s360_console;--> statement-breakpoint

-- Prices: a workspace asks and decides, and can never write a price itself.
GRANT SELECT, INSERT (tenant_id, user_id, title, details, countries, completes, minutes, needed_by), UPDATE (status, client_note, decided_by, decided_at, updated_at) ON price_requests TO s360_app;--> statement-breakpoint
GRANT SELECT, UPDATE ON price_requests TO s360_console;--> statement-breakpoint
ALTER TABLE price_requests ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE price_requests FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON price_requests USING (tenant_id = (SELECT app_tenant_id())) WITH CHECK (tenant_id = (SELECT app_tenant_id()));--> statement-breakpoint
CREATE POLICY console_access ON price_requests TO s360_console USING (true) WITH CHECK (true);--> statement-breakpoint
ALTER TABLE price_requests ADD CONSTRAINT price_requests_status_known CHECK (status IN ('asked', 'priced', 'confirmed', 'declined', 'withdrawn', 'refused', 'launched'));--> statement-breakpoint
ALTER TABLE price_requests ADD CONSTRAINT price_requests_price_complete CHECK (status NOT IN ('priced', 'confirmed', 'launched') OR (price IS NOT NULL AND currency IS NOT NULL));
