import { MESSAGES, submitWaitlist, type WaitlistSource } from '../lib/waitlist';

function initForm(form: HTMLFormElement): void {
  const input = form.querySelector<HTMLInputElement>('input[type="email"]');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const error = form.querySelector<HTMLElement>('[data-error]');
  const apiUrl = form.dataset.apiUrl;
  const source = form.dataset.source as WaitlistSource | undefined;
  if (!input || !button || !error || !apiUrl || !source) return;

  const showError = (message: string, invalid: boolean): void => {
    error.textContent = message;
    error.hidden = false;
    if (invalid) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', error.id);
    } else {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    button.disabled = true;
    void submitWaitlist(apiUrl, input.value, source).then((result) => {
      if (result.kind === 'success') {
        const done = document.createElement('p');
        done.setAttribute('role', 'status');
        done.className = 'form-success';
        done.textContent = MESSAGES.success;
        form.replaceWith(done);
        return;
      }
      showError(MESSAGES[result.kind], result.kind === 'invalid');
      button.disabled = false;
    });
  });

  // The submit button ships disabled so a click before this script runs cannot do a native submit.
  button.disabled = false;
}

document.querySelectorAll<HTMLFormElement>('form[data-waitlist]').forEach(initForm);

document.querySelectorAll<HTMLAnchorElement>('a[href="#waitlist"]').forEach((link) => {
  link.addEventListener('click', () => {
    // Fragment navigation resets focus after the click handler, so focus on the next task.
    setTimeout(() => {
      document
        .querySelector<HTMLInputElement>('#waitlist input[type="email"]')
        ?.focus({ preventScroll: true });
    }, 0);
  });
});
