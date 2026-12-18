import { z } from "zod";

// Validate untrusted data without runtime code generation under strict CSP.
z.config({ jitless: true });
