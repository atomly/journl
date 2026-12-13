export function ChatWelcome() {
  return (
    <div className="flex w-full max-w-(--thread-max-width) grow flex-col">
      <div className="flex w-full grow flex-col items-center justify-center">
        <p className="mt-4 text-center font-medium">
          What would you like to ask about your notes?
        </p>
      </div>
    </div>
  );
}
