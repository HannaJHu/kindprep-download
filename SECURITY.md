# Security

Found a way for someone to read another person's information, steal a key or run code through Kindprep? Please tell us in private.

1. Open the [Security tab](https://github.com/HannaJHu/kindprep-download/security).
2. Click **Report a vulnerability**.

Don't see that button? Open an [issue](https://github.com/HannaJHu/kindprep-download/issues) that only says "security", with no details, and we will set up a private way to talk.

Please do not put the details in a public issue. Only the newest version gets fixes.

## How the app is protected

- Keys are encrypted by Windows and are never shown again after you save them.
- The screens cannot load anything from the internet, and they run apart from the rest of the app.
- Each download is built by GitHub from the code on this page. You can check a file with `gh attestation verify Kindprep-Setup.exe --repo HannaJHu/kindprep-download`.
