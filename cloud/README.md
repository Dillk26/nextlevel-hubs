# Test builder

This folder is the **test** version of the builder behind the Google Forms. It makes the same pages as the live version, with the same builder programs. These things are different:

- Builds run on Google Cloud instead of GitHub. A build can take up to 55 minutes.
- Each form has its own AI, and study guides are written by Claude (see the table below).
- If the AI stops answering (Gemini for 10 minutes, Claude for 5), the builder asks once more. If that gets stuck too, the build stops and you get an email. (On GitHub, a stuck request holds up the page until the build's own time limit.)
- Pages open at the builder's own address, or at a Vercel address, instead of github.io.
- It works for more than one company. Each has its own name, logo, colors, approver, page limit and key.

| Form | Who writes the page | Files per request (you set this in the form) |
|---|---|---|
| SAT/ACT homework | Gemini 4 Neon; Claude Haiku 5.5 checks the answers | 10 |
| Subject tutoring | Gemini 4 Neon | 5 |
| Study guides | Claude Opus 5.6, at the thinking level "medium" | 10, or 20 with a second upload question |

To change the AI or the thinking level of the two study forms, edit [`lanes.mjs`](lanes.mjs). Then paste the line from step 1 again.

The pages also have fixes that the live version doesn't have yet:

- **Photos are straightened before the AI sees them,** also inside a PDF. When a page is photographed at a slight angle, the AI misreads its graphs ([the test](../bench/photos/README.md)). It uses no AI, so it's free, and takes about 3 seconds per photo.
- **Study guides are made in steps, so 20 pages of uploads fit.** Claude first plans the guide, then makes the screens, the drawings and new questions at the same time. In the live version, Gemini writes the whole page in one answer, and its limit is what cut off a long final.
- **Claude looks at the study guide before you do.** The builder opens every screen and drawing in a browser, on a laptop and a phone. Claude gets the pictures and a list of what doesn't work or is hard to read, and corrects it.
- **Study pages that are cut off or have broken code don't reach you.** This goes for subject tutoring, too. If something can't be corrected, you get an email with the reason instead of the page. Nobody but you checks what the page says, so still look at each one before you approve it.
- **A file the AI can't read stops the request before it costs anything,** and the email says which file. Word files, for example, have to be saved as a PDF. The live version leaves them out without telling you.
- **SAT/ACT: the answer check reads graphs from the page itself,** and compares every redrawn graph and table with it. It used to go by the first AI's drawing, so it repeated that AI's mistakes.
- **SAT/ACT: words in italics show as italics,** not with stars around them.
- **SAT/ACT: when several questions share a passage, each one shows every graph and table the passage mentions,** as long as the AI drew it for at least one of them.

Nothing here touches the live forms, sheets, scripts or pages.

A form's script sends each request to the front door (`server.mjs`) with the company's key. The front door checks the page limit and starts a build job (`run-job.mjs`). The job saves the finished page in private storage and reports back. The script then emails the review to the company's approver.

## 1. Set up Google Cloud

1. Sign in at [console.cloud.google.com](https://console.cloud.google.com), create a project just for testing, such as `study-hubs-test`, and link a billing account to it. Google asks for a card.
2. Make two keys just for testing, both called `tester`, so you can switch them off without affecting the live forms.
   - Gemini: the key has to belong to the new project, because Google's limits are shared by a whole project. In [AI Studio](https://aistudio.google.com), open **Dashboard > Projects**, choose **Import projects** and pick the new project. Then create the key in it on the **API Keys** page, and set a monthly spend cap for it on the **Spend** page.
   - Claude: create it on the [API keys page](https://platform.claude.com/settings/keys) of your Claude account.
3. Pick your project at the top of the page, open Cloud Shell (the `>_` button at the top right) and paste this line. If Google asks you to authorize Cloud Shell, allow it.

   ```bash
   cd ~ && { [ -d nextlevel-hubs ] || git clone --depth 1 -b claude/friendly-lamport-qg7vpg https://github.com/dillk26/nextlevel-hubs.git; } && cd nextlevel-hubs && git pull && bash cloud/setup.sh
   ```

It asks for the two keys and sets everything up. Then it adds the first company, Next Level: it asks which email address approves pages and how many pages a month are allowed (press Enter for no limit). Last, it makes a free sample page to prove that the whole chain works, and shows a **builder address** and Next Level's **builder key**. Keep the key private: anyone who has it can start builds that you pay for.

Paste the same line again whenever you want to update the builder.

## 2. Connect a test copy

Do this in the test copies of the three Sheets: SAT/ACT, subject tutoring (low tier) and large study guides. Never do it in the live ones.

1. In the test Sheet, open **Tools > Manage form > Edit form**. Make sure this opens the copy of the form, not the live one. Check that its file upload question is there and allows only PDF and image files, and click **Publish** if the top right doesn't already say "Published".
2. Open **Extensions > Apps Script**, select all the code, replace it with the new script and save.
   - SAT/ACT: copy everything on [this page](https://raw.githubusercontent.com/dillk26/nextlevel-hubs/claude/friendly-lamport-qg7vpg/apps-script/sat-act/Code.js).
   - Subject tutoring and study guides: use the file `study-hub-script.gs` that Claude sent you, for both. It isn't in this repository.
3. Choose **Deploy > New deployment > Web app**, with "Execute as: Me" and "Who has access: Anyone". Copy the web app address it gives you.
4. In **Project Settings > Script properties**, set these:

   | Property | Value |
   |---|---|
   | `BUILDER_URL` | the builder address |
   | `BUILDER_KEY` | the company's builder key |
   | `WEB_APP_URL` | the web app address from step 3 |
   | `FORM` | `subject`, only for subject tutoring. Leave it out for the other two forms. |

5. In **Triggers > Add Trigger**, choose the function `onFormSubmit`, the source "From spreadsheet" and the type "On form submit".
6. Check it. In the SAT/ACT Sheet, reload the page and choose **SAT/ACT Homework > Check setup** in the menu bar. For the two study forms, pick `checkSetup` at the top of the script editor and click **Run**. Both show the company, who approves its pages, its pages this month and anything you missed. `checkSetup` also shows which of the two forms it is.
7. Send the test form once. Use your own email address for both the tutor and the student.

Good to know:

- Don't run `setupSatActForm` or `setupTesterForm` in a copy, or choose "Set up form and tabs" in the SAT/ACT menu. Each of them makes another new form.
- Scripts that run under one Google account share its daily email limit, so test emails count toward the live forms' limit too.
- **Subject tutoring (low tier):** never switch on the script that came with the copy, because it publishes to the live site. Replace it as in step 2 above. The new script understands this form's questions.
- Anthropic keeps what Claude is sent for a study guide for 30 days. Claude Opus 5.6 can't be used without that.

## 3. Add a company

Have these ready: the company's name, its colors (written like `#1D3445`), its logo (a link or a file), the email address of the person who approves its pages, and how many pages a month it may make.

Any PNG, JPG, WebP or SVG logo works, in any size or shape, with light or dark letters. The tool trims it, picks a bar it can be seen on, and makes the small icon for the browser tab from it. If the company has its own square icon, you can give that too.

1. Paste this in Cloud Shell. `bright-path` stands for a short name you choose for the company.

   ```bash
   cd ~/nextlevel-hubs && node cloud/company.mjs bright-path
   ```

   It asks for the rest, tells you if a logo is too small or partly hard to see, makes a free sample page with the company's look and shows the company's own key. Open the sample page and check the logo and colors.

2. Make its forms: one for SAT/ACT homework, one for subject tutoring and one for study guides, or only the ones it needs. Start each with a new Google Sheet instead of copying another company's, so no student's details can end up with the wrong company.
   1. In the new Sheet, open **Extensions > Apps Script** and paste in the script from step 2 above.
   2. Add the script properties `BUILDER_URL` and `BUILDER_KEY`, and `FORM` with the value `subject` for subject tutoring.
   3. Pick `setupSatActForm` (or `setupTesterForm` for the two study forms) at the top of the editor and click **Run**. It makes the form with the company's name, and turns on its trigger. The log shows the form's edit link.
   4. Open that link and add a **File upload** question named `Homework pages (photos or PDF)`. Allow only PDF and image files, up to 100 MB each, and as many as in the table at the top. Google's limit is 10 files per question, so 20 files need a second upload question. Click **Publish** if the top right doesn't already say "Published".
   5. Deploy the web app and add `WEB_APP_URL`, as in step 2 above.
   6. For SAT/ACT, add the tutors' email addresses to the **Approved Tutors** tab. Only they can start builds.
   7. Check the setup and send the form once, as in step 2 above.

Later:

| To do this | Paste this in `~/nextlevel-hubs` |
|---|---|
| See every company, its pages this month and its AI cost | `node cloud/company.mjs` |
| Change a company's settings, or see its key again | `node cloud/company.mjs bright-path` |
| Switch its new pages off | the same line, with `0` as the page limit |
| Replace its key (the old one stops working) | `node cloud/company.mjs bright-path --new-key` |

Good to know:

- At the page limit, new requests are refused, and the approver and you get an email that says so. The count starts over on the 1st of the month (UTC). Failed pages and sample pages don't count.
- New settings apply to pages and emails made after the change. Finished pages keep their look.
- A client's emails don't show what a page cost in AI, but the Sheet does. Keep the Sheet to yourself if they shouldn't see it.
- Homework pages and study guides have a bar with the logo at the top. The bar is white, the company's main color or the logo's own background color, whichever shows the logo best. Without a logo, pages show the company's name instead.
- Emails still come from your own Google address, with the company's name as the sender.
- The settings are kept in your private storage, not in this repository.

## 4. Give a company's pages their own address (optional)

Paste this in Cloud Shell, with the company's short name at the end:

```bash
bash ~/nextlevel-hubs/cloud/deploy-site.sh next-level
```

It signs you in to Vercel, puts up a small site for that company and asks you to paste that site's address. The company's new pages then open there. Vercel's free plan is [for non-commercial use only](https://vercel.com/docs/limits/fair-use-guidelines), so work for a paying client needs the Pro plan.

For a client's own address, such as `hub.theirsite.com`, add it to the company's project in Vercel, have the client add the DNS record Vercel shows, then paste:

```bash
cd ~/nextlevel-hubs && node cloud/company.mjs bright-path --address https://hub.theirsite.com
```

It first checks that the address really shows the company's pages. With `none` instead of an address, new pages go back to the builder's own address.

## 5. Move the live forms over (later)

Do this only when the tests look right. The forms, the Sheets and every link already sent out stay the same.

1. Save a copy of the live script's code, then replace it with the new script from step 2. Without `BUILDER_URL` it does exactly what the live one does, so nothing changes yet.
2. Choose **Deploy > Manage deployments**, click the pencil, choose **New version** and click **Deploy**. The web app address stays the same.
3. Add the script properties `BUILDER_URL` and `BUILDER_KEY`, with Next Level's key. Leave the other properties as they are.
4. Send one request through the form and check the page and the emails. If the page still opens at github.io, the form is running an older version of the script: open **Triggers**, edit the form's trigger and choose the deployment "Head".

New pages open at the new address. Pages made before keep their old links. To go back, delete `BUILDER_URL`.

The low tier form can keep its current script. If you replace it one day, save a copy of its code first, and add the script property `FORM` with the value `subject`.

## If something goes wrong

- When a build fails, the script emails you the reason. Send the form again to retry. A study guide goes on from the steps that were finished, instead of paying for them again, if you send the same form with the same files within 7 days.
- "The Claude account has no credit left": add credit in the [Claude Console](https://platform.claude.com/settings/billing). You can also switch on auto-reload there.
- Each build's log is in Google Cloud under [Cloud Run > Jobs](https://console.cloud.google.com/run/jobs) > `study-hub-build`.
- The request of a failed build, and the finished steps of a study guide, are kept in private storage for 7 days, then deleted.

## Testing changes to this folder

This runs the real scripts and builders for Next Level and a made-up second company, against stand-ins for Google Cloud, Gemini and Claude. It spends nothing and touches nothing live.

```bash
npm ci --prefix sat-act && pip install pillow pillow-heif numpy opencv-python-headless pypdfium2 && node cloud/test/end-to-end.mjs
```

The top of `test/end-to-end.mjs` lists the options, such as testing the container image.
