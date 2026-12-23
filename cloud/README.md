# Test builder

This folder is the **test** version of the builder behind the Google Forms. It makes the same pages as the live version, with the same builder programs. Two things are different:

- Builds run on Google Cloud instead of GitHub. A build can take up to 55 minutes.
- Pages open at the builder's own address, or at a Vercel address, instead of github.io.

Nothing here touches the live forms, sheets, scripts or pages.

A form's script sends each request to the front door (`server.mjs`), which starts a build job (`run-job.mjs`). The job saves the finished page in private storage and reports back. The script then emails you the review, as it does today.

## 1. Set up Google Cloud

1. Sign in at [console.cloud.google.com](https://console.cloud.google.com), create a project and link a billing account to it. Google asks for a card.
2. Have a Gemini key and a Claude key ready. Make new ones just for testing, so you can switch them off without affecting the live forms.
3. Pick your project at the top of the page, open Cloud Shell (the `>_` button at the top right) and paste this line. If Google asks you to authorize Cloud Shell, allow it.

   ```bash
   cd ~ && { [ -d nextlevel-hubs ] || git clone --depth 1 -b claude/friendly-lamport-qg7vpg https://github.com/dillk26/nextlevel-hubs.git; } && cd nextlevel-hubs && git pull && bash cloud/setup.sh
   ```

It asks for the two keys, sets everything up and makes a test page to prove that the whole chain works. At the end it shows a **builder address** and a **builder key**. Keep the key private: anyone who has it can start builds that you pay for.

Paste the same line again whenever you want to update the builder or see the address and key again.

## 2. Connect a test copy

Do this in the test copy of the SAT/ACT Sheet and of the large study guide Sheet. Never do it in the live ones.

1. In the test Sheet, open **Tools > Manage form > Edit form**. Make sure this opens the copy of the form, not the live one. Check that its file upload question is there, and click **Publish** if the top right doesn't already say "Published".
2. Open **Extensions > Apps Script**. Find `https://api.github.com` (it appears once), replace it with the builder address and save. If the script is empty, first paste in the live version's code.
3. Choose **Deploy > New deployment > Web app**, with "Execute as: Me" and "Who has access: Anyone". Copy the web app address it gives you.
4. In **Project Settings > Script properties**, set these five:

   | Property | Value |
   |---|---|
   | `GITHUB_TOKEN` | the builder key |
   | `WEB_APP_URL` | the web app address from step 3 |
   | `REVIEW_EMAIL` | your email address |
   | `GITHUB_OWNER` | `dillk26` |
   | `GITHUB_REPO` | `nextlevel-hubs` |

5. In **Triggers > Add Trigger**, choose the function `onFormSubmit`, the source "From spreadsheet" and the type "On form submit".
6. For the SAT/ACT copy, reload the Sheet and choose **SAT/ACT Homework > Check setup** in its menu bar. It lists anything you missed.
7. Send the test form once. Use your own email address for both the tutor and the student.

Good to know:

- Don't run `setupSatActForm` or `setupTesterForm` in a copy, or choose "Set up form and tabs" in the SAT/ACT menu. Each of them makes another new form.
- The Sheet still says "BUILDING ON GITHUB" while a page is being made. Only the wording is old.
- Scripts that run under one Google account share its daily email limit, so test emails count toward the live forms' limit too.
- **Low tier form:** leave the script in its copy switched off, because that script publishes to the live site. To test this form, replace the copy's script with the large study guide script and follow the same steps. It understands this form's questions.

## 3. Give the pages a Vercel address (optional)

Paste this in Cloud Shell after step 1:

```bash
bash ~/nextlevel-hubs/cloud/deploy-site.sh
```

It signs you in to Vercel, puts up a small site and asks you to paste that site's address. New test pages then open there. Vercel's free plan is [for non-commercial use only](https://vercel.com/docs/limits/fair-use-guidelines), so work for a paying client needs the Pro plan.

For a client's own address, such as `hub.theirsite.com`, add it to the project in Vercel, have the client add the DNS record Vercel shows, then run the script again and paste that address.

## 4. Move the live forms over (later)

Do this only when the tests look right. The forms, the Sheets and every link already sent out stay the same.

1. In the live script, copy the value of `GITHUB_TOKEN` into a new property called `GITHUB_TOKEN_OLD`, so you can go back.
2. Set `GITHUB_TOKEN` to the builder key, replace `https://api.github.com` with the builder address and save. Leave the web app deployment as it is.
3. Send one request through the form and check the page and the emails. If the page still opens at github.io, the form is running an older version of the script: open **Triggers**, edit the form's trigger and choose the deployment "Head".

New pages open at the new address. Pages made before keep their old links. To go back, undo step 2.

The low tier form can keep its current script. If you replace it one day, save a copy of its code first.

## If something goes wrong

- When a build fails, the script emails you the reason. Send the form again to retry.
- Each build's log is in Google Cloud under [Cloud Run > Jobs](https://console.cloud.google.com/run/jobs) > `study-hub-build`.
- The request of a failed build is kept in private storage for 7 days, then deleted.

## Testing changes to this folder

This runs the real scripts and builders against stand-ins for Google Cloud, Gemini and Claude. It spends nothing and touches nothing live.

```bash
npm ci --prefix sat-act && node cloud/test/end-to-end.mjs
```

The top of `test/end-to-end.mjs` lists the options, such as testing the container image.
