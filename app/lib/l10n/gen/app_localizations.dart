import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:material_ui/material_ui.dart' show GlobalMaterialLocalizations;
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_ur.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of L
/// returned by `L.of(context)`.
///
/// Applications need to include `L.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'gen/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: L.localizationsDelegates,
///   supportedLocales: L.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the L.supportedLocales
/// property.
abstract class L {
  L(String locale) : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static L of(BuildContext context) {
    return Localizations.of<L>(context, L)!;
  }

  static const LocalizationsDelegate<L> delegate = _LDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegates.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates = <LocalizationsDelegate<dynamic>>[
    delegate,
    ...GlobalMaterialLocalizations.delegates,
  ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[Locale('en'), Locale('ur')];

  /// No description provided for @appName.
  ///
  /// In en, this message translates to:
  /// **'Mehfil Live Party'**
  String get appName;

  /// No description provided for @preview.
  ///
  /// In en, this message translates to:
  /// **'PREVIEW'**
  String get preview;

  /// No description provided for @tagline.
  ///
  /// In en, this message translates to:
  /// **'Your voice. Your people. Your mehfil.'**
  String get tagline;

  /// No description provided for @errorGeneric.
  ///
  /// In en, this message translates to:
  /// **'Something went wrong. Please try again.'**
  String get errorGeneric;

  /// No description provided for @errorSignIn.
  ///
  /// In en, this message translates to:
  /// **'Please sign in again.'**
  String get errorSignIn;

  /// No description provided for @errorNotAllowed.
  ///
  /// In en, this message translates to:
  /// **'You are not allowed to do this.'**
  String get errorNotAllowed;

  /// No description provided for @errorSlowDown.
  ///
  /// In en, this message translates to:
  /// **'Too many attempts. Please wait a moment.'**
  String get errorSlowDown;

  /// No description provided for @errorUnavailable.
  ///
  /// In en, this message translates to:
  /// **'This is not available right now.'**
  String get errorUnavailable;

  /// No description provided for @errorNotFound.
  ///
  /// In en, this message translates to:
  /// **'Not found.'**
  String get errorNotFound;

  /// No description provided for @errorAlready.
  ///
  /// In en, this message translates to:
  /// **'This was already done.'**
  String get errorAlready;

  /// No description provided for @errorInput.
  ///
  /// In en, this message translates to:
  /// **'Please check what you entered.'**
  String get errorInput;

  /// No description provided for @errorNotNow.
  ///
  /// In en, this message translates to:
  /// **'This cannot be done right now.'**
  String get errorNotNow;

  /// No description provided for @cancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get cancel;

  /// No description provided for @confirm.
  ///
  /// In en, this message translates to:
  /// **'Confirm'**
  String get confirm;

  /// No description provided for @retry.
  ///
  /// In en, this message translates to:
  /// **'Try again'**
  String get retry;

  /// No description provided for @back.
  ///
  /// In en, this message translates to:
  /// **'Go back'**
  String get back;

  /// No description provided for @save.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get save;

  /// No description provided for @saved.
  ///
  /// In en, this message translates to:
  /// **'Saved'**
  String get saved;

  /// No description provided for @done.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get done;

  /// No description provided for @delete.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get delete;

  /// No description provided for @remove.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get remove;

  /// No description provided for @send.
  ///
  /// In en, this message translates to:
  /// **'Send'**
  String get send;

  /// No description provided for @sent.
  ///
  /// In en, this message translates to:
  /// **'Sent'**
  String get sent;

  /// No description provided for @more.
  ///
  /// In en, this message translates to:
  /// **'More'**
  String get more;

  /// No description provided for @all.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get all;

  /// No description provided for @search.
  ///
  /// In en, this message translates to:
  /// **'Search'**
  String get search;

  /// No description provided for @accept.
  ///
  /// In en, this message translates to:
  /// **'Accept'**
  String get accept;

  /// No description provided for @decline.
  ///
  /// In en, this message translates to:
  /// **'Decline'**
  String get decline;

  /// No description provided for @approve.
  ///
  /// In en, this message translates to:
  /// **'Approve'**
  String get approve;

  /// No description provided for @reject.
  ///
  /// In en, this message translates to:
  /// **'Reject'**
  String get reject;

  /// No description provided for @dismiss.
  ///
  /// In en, this message translates to:
  /// **'Dismiss'**
  String get dismiss;

  /// No description provided for @reason.
  ///
  /// In en, this message translates to:
  /// **'Reason'**
  String get reason;

  /// No description provided for @note.
  ///
  /// In en, this message translates to:
  /// **'Note'**
  String get note;

  /// No description provided for @amount.
  ///
  /// In en, this message translates to:
  /// **'Amount'**
  String get amount;

  /// No description provided for @cost.
  ///
  /// In en, this message translates to:
  /// **'Cost'**
  String get cost;

  /// No description provided for @price.
  ///
  /// In en, this message translates to:
  /// **'Price'**
  String get price;

  /// No description provided for @history.
  ///
  /// In en, this message translates to:
  /// **'History'**
  String get history;

  /// No description provided for @advanced.
  ///
  /// In en, this message translates to:
  /// **'Advanced'**
  String get advanced;

  /// No description provided for @online.
  ///
  /// In en, this message translates to:
  /// **'Online'**
  String get online;

  /// No description provided for @offline.
  ///
  /// In en, this message translates to:
  /// **'Offline'**
  String get offline;

  /// No description provided for @phoneNumber.
  ///
  /// In en, this message translates to:
  /// **'Phone number'**
  String get phoneNumber;

  /// No description provided for @invalidPhone.
  ///
  /// In en, this message translates to:
  /// **'Enter a valid phone number.'**
  String get invalidPhone;

  /// No description provided for @sendCode.
  ///
  /// In en, this message translates to:
  /// **'Send code'**
  String get sendCode;

  /// No description provided for @codeSentTo.
  ///
  /// In en, this message translates to:
  /// **'We sent a code to {value}'**
  String codeSentTo(String value);

  /// No description provided for @verify.
  ///
  /// In en, this message translates to:
  /// **'Verify'**
  String get verify;

  /// No description provided for @changeNumber.
  ///
  /// In en, this message translates to:
  /// **'Change number'**
  String get changeNumber;

  /// No description provided for @googleSignIn.
  ///
  /// In en, this message translates to:
  /// **'Continue with Google'**
  String get googleSignIn;

  /// No description provided for @agreeTerms.
  ///
  /// In en, this message translates to:
  /// **'I am 18 or older and agree to the Terms, Privacy Policy and Community Rules.'**
  String get agreeTerms;

  /// No description provided for @accountSuspended.
  ///
  /// In en, this message translates to:
  /// **'This account is suspended. Contact support if you think this is a mistake.'**
  String get accountSuspended;

  /// No description provided for @signOut.
  ///
  /// In en, this message translates to:
  /// **'Sign out'**
  String get signOut;

  /// No description provided for @home.
  ///
  /// In en, this message translates to:
  /// **'Home'**
  String get home;

  /// No description provided for @moments.
  ///
  /// In en, this message translates to:
  /// **'Moments'**
  String get moments;

  /// No description provided for @messages.
  ///
  /// In en, this message translates to:
  /// **'Messages'**
  String get messages;

  /// No description provided for @me.
  ///
  /// In en, this message translates to:
  /// **'Me'**
  String get me;

  /// No description provided for @createRoom.
  ///
  /// In en, this message translates to:
  /// **'Create room'**
  String get createRoom;

  /// No description provided for @yourRoom.
  ///
  /// In en, this message translates to:
  /// **'Your room is open'**
  String get yourRoom;

  /// No description provided for @openRoom.
  ///
  /// In en, this message translates to:
  /// **'Enter room'**
  String get openRoom;

  /// No description provided for @searchRooms.
  ///
  /// In en, this message translates to:
  /// **'Room name or ID'**
  String get searchRooms;

  /// No description provided for @searchHint.
  ///
  /// In en, this message translates to:
  /// **'Search by the start of a room name, or its ID'**
  String get searchHint;

  /// No description provided for @recommended.
  ///
  /// In en, this message translates to:
  /// **'Recommended for you'**
  String get recommended;

  /// No description provided for @popular.
  ///
  /// In en, this message translates to:
  /// **'Popular rooms'**
  String get popular;

  /// No description provided for @noRooms.
  ///
  /// In en, this message translates to:
  /// **'No rooms here yet. Start the first mehfil.'**
  String get noRooms;

  /// No description provided for @catMusic.
  ///
  /// In en, this message translates to:
  /// **'Music'**
  String get catMusic;

  /// No description provided for @catGame.
  ///
  /// In en, this message translates to:
  /// **'Games'**
  String get catGame;

  /// No description provided for @catPoetry.
  ///
  /// In en, this message translates to:
  /// **'Poetry'**
  String get catPoetry;

  /// No description provided for @catFriendship.
  ///
  /// In en, this message translates to:
  /// **'Friendship'**
  String get catFriendship;

  /// No description provided for @catFunny.
  ///
  /// In en, this message translates to:
  /// **'Funny'**
  String get catFunny;

  /// No description provided for @catFamily.
  ///
  /// In en, this message translates to:
  /// **'Family'**
  String get catFamily;

  /// No description provided for @category.
  ///
  /// In en, this message translates to:
  /// **'Category'**
  String get category;

  /// No description provided for @privacy.
  ///
  /// In en, this message translates to:
  /// **'Who can join'**
  String get privacy;

  /// No description provided for @public.
  ///
  /// In en, this message translates to:
  /// **'Everyone'**
  String get public;

  /// No description provided for @password.
  ///
  /// In en, this message translates to:
  /// **'Password'**
  String get password;

  /// No description provided for @inviteOnly.
  ///
  /// In en, this message translates to:
  /// **'Invite only'**
  String get inviteOnly;

  /// No description provided for @passwordRule.
  ///
  /// In en, this message translates to:
  /// **'Password, 4 to 20 characters'**
  String get passwordRule;

  /// No description provided for @roomPassword.
  ///
  /// In en, this message translates to:
  /// **'Room password'**
  String get roomPassword;

  /// No description provided for @roomTitle.
  ///
  /// In en, this message translates to:
  /// **'Room name'**
  String get roomTitle;

  /// No description provided for @micSeats.
  ///
  /// In en, this message translates to:
  /// **'Mic seats'**
  String get micSeats;

  /// No description provided for @startMehfil.
  ///
  /// In en, this message translates to:
  /// **'Start mehfil'**
  String get startMehfil;

  /// No description provided for @rankings.
  ///
  /// In en, this message translates to:
  /// **'Rankings'**
  String get rankings;

  /// No description provided for @topGifters.
  ///
  /// In en, this message translates to:
  /// **'Top Rich'**
  String get topGifters;

  /// No description provided for @topHosts.
  ///
  /// In en, this message translates to:
  /// **'Top Hosts'**
  String get topHosts;

  /// No description provided for @topRooms.
  ///
  /// In en, this message translates to:
  /// **'Top Rooms'**
  String get topRooms;

  /// No description provided for @daily.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get daily;

  /// No description provided for @weekly.
  ///
  /// In en, this message translates to:
  /// **'This week'**
  String get weekly;

  /// No description provided for @noRankings.
  ///
  /// In en, this message translates to:
  /// **'No one is ranked yet.'**
  String get noRankings;

  /// No description provided for @joining.
  ///
  /// In en, this message translates to:
  /// **'Joining the mehfil…'**
  String get joining;

  /// No description provided for @joined.
  ///
  /// In en, this message translates to:
  /// **'{name} joined'**
  String joined(String name);

  /// No description provided for @roomEnded.
  ///
  /// In en, this message translates to:
  /// **'You are no longer in this room.'**
  String get roomEnded;

  /// No description provided for @youLeft.
  ///
  /// In en, this message translates to:
  /// **'You left the room.'**
  String get youLeft;

  /// No description provided for @leave.
  ///
  /// In en, this message translates to:
  /// **'Leave'**
  String get leave;

  /// No description provided for @leaveRoomTitle.
  ///
  /// In en, this message translates to:
  /// **'Leave this room?'**
  String get leaveRoomTitle;

  /// No description provided for @sayHi.
  ///
  /// In en, this message translates to:
  /// **'Say salam…'**
  String get sayHi;

  /// No description provided for @mute.
  ///
  /// In en, this message translates to:
  /// **'Mute'**
  String get mute;

  /// No description provided for @unmute.
  ///
  /// In en, this message translates to:
  /// **'Unmute'**
  String get unmute;

  /// No description provided for @allowMic.
  ///
  /// In en, this message translates to:
  /// **'Allow mic'**
  String get allowMic;

  /// No description provided for @takeSeat.
  ///
  /// In en, this message translates to:
  /// **'Take the mic'**
  String get takeSeat;

  /// No description provided for @leaveSeat.
  ///
  /// In en, this message translates to:
  /// **'Leave seat'**
  String get leaveSeat;

  /// No description provided for @lockSeat.
  ///
  /// In en, this message translates to:
  /// **'Lock seat'**
  String get lockSeat;

  /// No description provided for @unlockSeat.
  ///
  /// In en, this message translates to:
  /// **'Unlock seat'**
  String get unlockSeat;

  /// No description provided for @removeFromSeat.
  ///
  /// In en, this message translates to:
  /// **'Remove from seat'**
  String get removeFromSeat;

  /// No description provided for @inviteToMic.
  ///
  /// In en, this message translates to:
  /// **'Invite to mic'**
  String get inviteToMic;

  /// No description provided for @inviteSent.
  ///
  /// In en, this message translates to:
  /// **'Invitation sent'**
  String get inviteSent;

  /// No description provided for @micInviteTitle.
  ///
  /// In en, this message translates to:
  /// **'The host invites you to the mic'**
  String get micInviteTitle;

  /// No description provided for @micNeeded.
  ///
  /// In en, this message translates to:
  /// **'Allow the microphone in your phone settings to record.'**
  String get micNeeded;

  /// No description provided for @makeCohost.
  ///
  /// In en, this message translates to:
  /// **'Make co-host'**
  String get makeCohost;

  /// No description provided for @removeCohost.
  ///
  /// In en, this message translates to:
  /// **'Remove co-host'**
  String get removeCohost;

  /// No description provided for @kick.
  ///
  /// In en, this message translates to:
  /// **'Remove for 10 min'**
  String get kick;

  /// No description provided for @ban.
  ///
  /// In en, this message translates to:
  /// **'Ban'**
  String get ban;

  /// No description provided for @unban.
  ///
  /// In en, this message translates to:
  /// **'Remove ban'**
  String get unban;

  /// No description provided for @banTitle.
  ///
  /// In en, this message translates to:
  /// **'Ban {name}?'**
  String banTitle(String name);

  /// No description provided for @host.
  ///
  /// In en, this message translates to:
  /// **'Host'**
  String get host;

  /// No description provided for @seller.
  ///
  /// In en, this message translates to:
  /// **'Seller'**
  String get seller;

  /// No description provided for @noOne.
  ///
  /// In en, this message translates to:
  /// **'No one here yet.'**
  String get noOne;

  /// No description provided for @roomSettings.
  ///
  /// In en, this message translates to:
  /// **'Room settings'**
  String get roomSettings;

  /// No description provided for @roomLevel.
  ///
  /// In en, this message translates to:
  /// **'Room level {n}'**
  String roomLevel(int n);

  /// No description provided for @seatsUnlocked.
  ///
  /// In en, this message translates to:
  /// **'up to {n} seats'**
  String seatsUnlocked(int n);

  /// No description provided for @announcement.
  ///
  /// In en, this message translates to:
  /// **'Announcement'**
  String get announcement;

  /// No description provided for @closeRoom.
  ///
  /// In en, this message translates to:
  /// **'Close room'**
  String get closeRoom;

  /// No description provided for @closeRoomTitle.
  ///
  /// In en, this message translates to:
  /// **'Close this room for everyone?'**
  String get closeRoomTitle;

  /// No description provided for @karaokeMusic.
  ///
  /// In en, this message translates to:
  /// **'Karaoke and music'**
  String get karaokeMusic;

  /// No description provided for @songs.
  ///
  /// In en, this message translates to:
  /// **'Songs'**
  String get songs;

  /// No description provided for @sing.
  ///
  /// In en, this message translates to:
  /// **'Sing this'**
  String get sing;

  /// No description provided for @singQueue.
  ///
  /// In en, this message translates to:
  /// **'Singers'**
  String get singQueue;

  /// No description provided for @nextSinger.
  ///
  /// In en, this message translates to:
  /// **'Next singer'**
  String get nextSinger;

  /// No description provided for @queueEmpty.
  ///
  /// In en, this message translates to:
  /// **'No one is waiting to sing.'**
  String get queueEmpty;

  /// No description provided for @playMusic.
  ///
  /// In en, this message translates to:
  /// **'Play in room'**
  String get playMusic;

  /// No description provided for @noTracks.
  ///
  /// In en, this message translates to:
  /// **'No licensed songs have been added yet.'**
  String get noTracks;

  /// No description provided for @voiceConnecting.
  ///
  /// In en, this message translates to:
  /// **'Connecting voice…'**
  String get voiceConnecting;

  /// No description provided for @voiceReconnecting.
  ///
  /// In en, this message translates to:
  /// **'Weak connection. Reconnecting voice…'**
  String get voiceReconnecting;

  /// No description provided for @voiceFailed.
  ///
  /// In en, this message translates to:
  /// **'Voice is not connected. Tap to try again.'**
  String get voiceFailed;

  /// No description provided for @gift.
  ///
  /// In en, this message translates to:
  /// **'Gift'**
  String get gift;

  /// No description provided for @gifts.
  ///
  /// In en, this message translates to:
  /// **'Gifts'**
  String get gifts;

  /// No description provided for @noGifts.
  ///
  /// In en, this message translates to:
  /// **'No gifts available.'**
  String get noGifts;

  /// No description provided for @giftSent.
  ///
  /// In en, this message translates to:
  /// **'{name} sent {gift} ×{count} to {to}'**
  String giftSent(String name, String gift, int count, String to);

  /// No description provided for @balance.
  ///
  /// In en, this message translates to:
  /// **'Balance'**
  String get balance;

  /// No description provided for @report.
  ///
  /// In en, this message translates to:
  /// **'Report'**
  String get report;

  /// No description provided for @reportRoom.
  ///
  /// In en, this message translates to:
  /// **'Report room'**
  String get reportRoom;

  /// No description provided for @reportWhy.
  ///
  /// In en, this message translates to:
  /// **'What is wrong?'**
  String get reportWhy;

  /// No description provided for @reportThanks.
  ///
  /// In en, this message translates to:
  /// **'Thank you. Our team will review it.'**
  String get reportThanks;

  /// No description provided for @repSpam.
  ///
  /// In en, this message translates to:
  /// **'Spam'**
  String get repSpam;

  /// No description provided for @repAbuse.
  ///
  /// In en, this message translates to:
  /// **'Abuse or harassment'**
  String get repAbuse;

  /// No description provided for @repSexual.
  ///
  /// In en, this message translates to:
  /// **'Sexual content'**
  String get repSexual;

  /// No description provided for @repFraud.
  ///
  /// In en, this message translates to:
  /// **'Fraud or scam'**
  String get repFraud;

  /// No description provided for @repMinor.
  ///
  /// In en, this message translates to:
  /// **'A child may be at risk'**
  String get repMinor;

  /// No description provided for @repOther.
  ///
  /// In en, this message translates to:
  /// **'Something else'**
  String get repOther;

  /// No description provided for @photo.
  ///
  /// In en, this message translates to:
  /// **'Photo'**
  String get photo;

  /// No description provided for @voiceMessage.
  ///
  /// In en, this message translates to:
  /// **'Voice message'**
  String get voiceMessage;

  /// No description provided for @friends.
  ///
  /// In en, this message translates to:
  /// **'Friends'**
  String get friends;

  /// No description provided for @noMessages.
  ///
  /// In en, this message translates to:
  /// **'No messages yet. Meet someone in a room.'**
  String get noMessages;

  /// No description provided for @startChat.
  ///
  /// In en, this message translates to:
  /// **'Say salam to start.'**
  String get startChat;

  /// No description provided for @typeMessage.
  ///
  /// In en, this message translates to:
  /// **'Message'**
  String get typeMessage;

  /// No description provided for @recording.
  ///
  /// In en, this message translates to:
  /// **'Recording… {n}s'**
  String recording(int n);

  /// No description provided for @youBlocked.
  ///
  /// In en, this message translates to:
  /// **'You blocked this person.'**
  String get youBlocked;

  /// No description provided for @requests.
  ///
  /// In en, this message translates to:
  /// **'Requests'**
  String get requests;

  /// No description provided for @following.
  ///
  /// In en, this message translates to:
  /// **'Following'**
  String get following;

  /// No description provided for @followers.
  ///
  /// In en, this message translates to:
  /// **'Followers'**
  String get followers;

  /// No description provided for @follow.
  ///
  /// In en, this message translates to:
  /// **'Follow'**
  String get follow;

  /// No description provided for @noFriends.
  ///
  /// In en, this message translates to:
  /// **'No friends yet.'**
  String get noFriends;

  /// No description provided for @noRequests.
  ///
  /// In en, this message translates to:
  /// **'No requests.'**
  String get noRequests;

  /// No description provided for @noFollowing.
  ///
  /// In en, this message translates to:
  /// **'You are not following anyone yet.'**
  String get noFollowing;

  /// No description provided for @findUser.
  ///
  /// In en, this message translates to:
  /// **'Find by ID'**
  String get findUser;

  /// No description provided for @enterUserId.
  ///
  /// In en, this message translates to:
  /// **'Enter user ID'**
  String get enterUserId;

  /// No description provided for @notifications.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get notifications;

  /// No description provided for @noNotifications.
  ///
  /// In en, this message translates to:
  /// **'Nothing new.'**
  String get noNotifications;

  /// No description provided for @nFollow.
  ///
  /// In en, this message translates to:
  /// **'{name} started following you'**
  String nFollow(String name);

  /// No description provided for @nFriend.
  ///
  /// In en, this message translates to:
  /// **'{name} sent a friend request'**
  String nFriend(String name);

  /// No description provided for @nFriendOk.
  ///
  /// In en, this message translates to:
  /// **'{name} is now your friend'**
  String nFriendOk(String name);

  /// No description provided for @nRoom.
  ///
  /// In en, this message translates to:
  /// **'{name} invited you to {room}'**
  String nRoom(String name, String room);

  /// No description provided for @nTrade.
  ///
  /// In en, this message translates to:
  /// **'{name} sent a coin request'**
  String nTrade(String name);

  /// No description provided for @nWithdraw.
  ///
  /// In en, this message translates to:
  /// **'Withdrawal request updated'**
  String get nWithdraw;

  /// No description provided for @nFamily.
  ///
  /// In en, this message translates to:
  /// **'{name} wants to join your family'**
  String nFamily(String name);

  /// No description provided for @nFamilyOk.
  ///
  /// In en, this message translates to:
  /// **'You are now in the family'**
  String get nFamilyOk;

  /// No description provided for @nApproved.
  ///
  /// In en, this message translates to:
  /// **'Your application was approved'**
  String get nApproved;

  /// No description provided for @nReviewed.
  ///
  /// In en, this message translates to:
  /// **'Your application was reviewed'**
  String get nReviewed;

  /// No description provided for @post.
  ///
  /// In en, this message translates to:
  /// **'Post'**
  String get post;

  /// No description provided for @shareMoment.
  ///
  /// In en, this message translates to:
  /// **'Share a moment…'**
  String get shareMoment;

  /// No description provided for @deleteMoment.
  ///
  /// In en, this message translates to:
  /// **'Delete this moment?'**
  String get deleteMoment;

  /// No description provided for @noMoments.
  ///
  /// In en, this message translates to:
  /// **'No moments yet.'**
  String get noMoments;

  /// No description provided for @noComments.
  ///
  /// In en, this message translates to:
  /// **'No comments yet.'**
  String get noComments;

  /// No description provided for @addComment.
  ///
  /// In en, this message translates to:
  /// **'Add a comment'**
  String get addComment;

  /// No description provided for @wallet.
  ///
  /// In en, this message translates to:
  /// **'Wallet'**
  String get wallet;

  /// No description provided for @coins.
  ///
  /// In en, this message translates to:
  /// **'Coins'**
  String get coins;

  /// No description provided for @diamonds.
  ///
  /// In en, this message translates to:
  /// **'Diamonds'**
  String get diamonds;

  /// No description provided for @points.
  ///
  /// In en, this message translates to:
  /// **'Points'**
  String get points;

  /// No description provided for @onHold.
  ///
  /// In en, this message translates to:
  /// **'On hold'**
  String get onHold;

  /// No description provided for @exchange.
  ///
  /// In en, this message translates to:
  /// **'Exchange'**
  String get exchange;

  /// No description provided for @exchangeTitle.
  ///
  /// In en, this message translates to:
  /// **'Exchange for coins'**
  String get exchangeTitle;

  /// No description provided for @exchangeOneWay.
  ///
  /// In en, this message translates to:
  /// **'Coins cannot be changed back.'**
  String get exchangeOneWay;

  /// No description provided for @buyCoins.
  ///
  /// In en, this message translates to:
  /// **'Buy coins'**
  String get buyCoins;

  /// No description provided for @testMode.
  ///
  /// In en, this message translates to:
  /// **'TEST MODE'**
  String get testMode;

  /// No description provided for @purchasesClosed.
  ///
  /// In en, this message translates to:
  /// **'Coin purchases are not open yet.'**
  String get purchasesClosed;

  /// No description provided for @checkoutPending.
  ///
  /// In en, this message translates to:
  /// **'Online checkout is waiting for merchant approval.'**
  String get checkoutPending;

  /// No description provided for @testPayTitle.
  ///
  /// In en, this message translates to:
  /// **'Test payment'**
  String get testPayTitle;

  /// No description provided for @testPayBody.
  ///
  /// In en, this message translates to:
  /// **'No real money is charged. Add test coins?'**
  String get testPayBody;

  /// No description provided for @noTransactions.
  ///
  /// In en, this message translates to:
  /// **'No transactions yet.'**
  String get noTransactions;

  /// No description provided for @txGiftSent.
  ///
  /// In en, this message translates to:
  /// **'Gift sent'**
  String get txGiftSent;

  /// No description provided for @txGiftReceived.
  ///
  /// In en, this message translates to:
  /// **'Gift received'**
  String get txGiftReceived;

  /// No description provided for @txPurchase.
  ///
  /// In en, this message translates to:
  /// **'Coin purchase'**
  String get txPurchase;

  /// No description provided for @txTask.
  ///
  /// In en, this message translates to:
  /// **'Task reward'**
  String get txTask;

  /// No description provided for @txCommission.
  ///
  /// In en, this message translates to:
  /// **'Agency commission'**
  String get txCommission;

  /// No description provided for @txFamily.
  ///
  /// In en, this message translates to:
  /// **'Family reward'**
  String get txFamily;

  /// No description provided for @txAdjust.
  ///
  /// In en, this message translates to:
  /// **'Support adjustment'**
  String get txAdjust;

  /// No description provided for @txTrade.
  ///
  /// In en, this message translates to:
  /// **'Coin trade'**
  String get txTrade;

  /// No description provided for @sellers.
  ///
  /// In en, this message translates to:
  /// **'Coin sellers'**
  String get sellers;

  /// No description provided for @noSellers.
  ///
  /// In en, this message translates to:
  /// **'No verified sellers yet.'**
  String get noSellers;

  /// No description provided for @becomeSeller.
  ///
  /// In en, this message translates to:
  /// **'Become a verified coin seller'**
  String get becomeSeller;

  /// No description provided for @sellerOnline.
  ///
  /// In en, this message translates to:
  /// **'Show me as online'**
  String get sellerOnline;

  /// No description provided for @apply.
  ///
  /// In en, this message translates to:
  /// **'Apply'**
  String get apply;

  /// No description provided for @applicationPending.
  ///
  /// In en, this message translates to:
  /// **'Your application is being reviewed.'**
  String get applicationPending;

  /// No description provided for @applicationSent.
  ///
  /// In en, this message translates to:
  /// **'Application sent'**
  String get applicationSent;

  /// No description provided for @whatsappNumber.
  ///
  /// In en, this message translates to:
  /// **'WhatsApp number'**
  String get whatsappNumber;

  /// No description provided for @city.
  ///
  /// In en, this message translates to:
  /// **'City'**
  String get city;

  /// No description provided for @tradingClosed.
  ///
  /// In en, this message translates to:
  /// **'Coin trading is not open yet.'**
  String get tradingClosed;

  /// No description provided for @buy.
  ///
  /// In en, this message translates to:
  /// **'Buy'**
  String get buy;

  /// No description provided for @sell.
  ///
  /// In en, this message translates to:
  /// **'Sell'**
  String get sell;

  /// No description provided for @buySafety.
  ///
  /// In en, this message translates to:
  /// **'Pay only after the seller accepts and the coins are held. Never share a PIN or OTP.'**
  String get buySafety;

  /// No description provided for @sellSafety.
  ///
  /// In en, this message translates to:
  /// **'Release coins only after the money is in your account.'**
  String get sellSafety;

  /// No description provided for @sendRequest.
  ///
  /// In en, this message translates to:
  /// **'Send request'**
  String get sendRequest;

  /// No description provided for @requestSent.
  ///
  /// In en, this message translates to:
  /// **'Request sent'**
  String get requestSent;

  /// No description provided for @myTrades.
  ///
  /// In en, this message translates to:
  /// **'My trades'**
  String get myTrades;

  /// No description provided for @trades.
  ///
  /// In en, this message translates to:
  /// **'Trades'**
  String get trades;

  /// No description provided for @noTrades.
  ///
  /// In en, this message translates to:
  /// **'No trades yet.'**
  String get noTrades;

  /// No description provided for @paymentReceived.
  ///
  /// In en, this message translates to:
  /// **'I received payment'**
  String get paymentReceived;

  /// No description provided for @releaseTitle.
  ///
  /// In en, this message translates to:
  /// **'Release the coins?'**
  String get releaseTitle;

  /// No description provided for @releaseBody.
  ///
  /// In en, this message translates to:
  /// **'Check your account first. This cannot be undone.'**
  String get releaseBody;

  /// No description provided for @releaseCoins.
  ///
  /// In en, this message translates to:
  /// **'Release coins'**
  String get releaseCoins;

  /// No description provided for @stPending.
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get stPending;

  /// No description provided for @stSeller.
  ///
  /// In en, this message translates to:
  /// **'Waiting for seller'**
  String get stSeller;

  /// No description provided for @stAdmin.
  ///
  /// In en, this message translates to:
  /// **'Waiting for review'**
  String get stAdmin;

  /// No description provided for @stAccepted.
  ///
  /// In en, this message translates to:
  /// **'Accepted'**
  String get stAccepted;

  /// No description provided for @stApproved.
  ///
  /// In en, this message translates to:
  /// **'Approved'**
  String get stApproved;

  /// No description provided for @stCompleted.
  ///
  /// In en, this message translates to:
  /// **'Completed'**
  String get stCompleted;

  /// No description provided for @stRejected.
  ///
  /// In en, this message translates to:
  /// **'Rejected'**
  String get stRejected;

  /// No description provided for @stCancelled.
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get stCancelled;

  /// No description provided for @withdraw.
  ///
  /// In en, this message translates to:
  /// **'Withdraw'**
  String get withdraw;

  /// No description provided for @newRequest.
  ///
  /// In en, this message translates to:
  /// **'New'**
  String get newRequest;

  /// No description provided for @assigned.
  ///
  /// In en, this message translates to:
  /// **'Assigned to me'**
  String get assigned;

  /// No description provided for @withdrawalsClosed.
  ///
  /// In en, this message translates to:
  /// **'Withdrawals are not open yet. Your diamonds stay safe in your wallet.'**
  String get withdrawalsClosed;

  /// No description provided for @minimum.
  ///
  /// In en, this message translates to:
  /// **'Minimum {n}'**
  String minimum(String n);

  /// No description provided for @payTo.
  ///
  /// In en, this message translates to:
  /// **'Pay to'**
  String get payTo;

  /// No description provided for @accountName.
  ///
  /// In en, this message translates to:
  /// **'Account name'**
  String get accountName;

  /// No description provided for @accountNumber.
  ///
  /// In en, this message translates to:
  /// **'Mobile account number'**
  String get accountNumber;

  /// No description provided for @payThroughSeller.
  ///
  /// In en, this message translates to:
  /// **'Paid by'**
  String get payThroughSeller;

  /// No description provided for @mehfilTeam.
  ///
  /// In en, this message translates to:
  /// **'Mehfil team'**
  String get mehfilTeam;

  /// No description provided for @requestWithdrawal.
  ///
  /// In en, this message translates to:
  /// **'Request withdrawal'**
  String get requestWithdrawal;

  /// No description provided for @paymentReference.
  ///
  /// In en, this message translates to:
  /// **'Payment reference'**
  String get paymentReference;

  /// No description provided for @markPaid.
  ///
  /// In en, this message translates to:
  /// **'Mark as paid'**
  String get markPaid;

  /// No description provided for @families.
  ///
  /// In en, this message translates to:
  /// **'Families'**
  String get families;

  /// No description provided for @myFamily.
  ///
  /// In en, this message translates to:
  /// **'My family'**
  String get myFamily;

  /// No description provided for @createFamily.
  ///
  /// In en, this message translates to:
  /// **'Create family'**
  String get createFamily;

  /// No description provided for @noFamilies.
  ///
  /// In en, this message translates to:
  /// **'No families yet.'**
  String get noFamilies;

  /// No description provided for @familyName.
  ///
  /// In en, this message translates to:
  /// **'Family name'**
  String get familyName;

  /// No description provided for @familyTag.
  ///
  /// In en, this message translates to:
  /// **'Tag, 2 to 5 letters'**
  String get familyTag;

  /// No description provided for @motto.
  ///
  /// In en, this message translates to:
  /// **'Motto'**
  String get motto;

  /// No description provided for @memberCount.
  ///
  /// In en, this message translates to:
  /// **'{n} members'**
  String memberCount(int n);

  /// No description provided for @members.
  ///
  /// In en, this message translates to:
  /// **'Members'**
  String get members;

  /// No description provided for @contribution.
  ///
  /// In en, this message translates to:
  /// **'Contribution'**
  String get contribution;

  /// No description provided for @owner.
  ///
  /// In en, this message translates to:
  /// **'Leader'**
  String get owner;

  /// No description provided for @elder.
  ///
  /// In en, this message translates to:
  /// **'Admin'**
  String get elder;

  /// No description provided for @makeElder.
  ///
  /// In en, this message translates to:
  /// **'Make admin'**
  String get makeElder;

  /// No description provided for @removeElder.
  ///
  /// In en, this message translates to:
  /// **'Remove admin'**
  String get removeElder;

  /// No description provided for @chat.
  ///
  /// In en, this message translates to:
  /// **'Chat'**
  String get chat;

  /// No description provided for @events.
  ///
  /// In en, this message translates to:
  /// **'Events'**
  String get events;

  /// No description provided for @eventTitle.
  ///
  /// In en, this message translates to:
  /// **'Event name'**
  String get eventTitle;

  /// No description provided for @addEvent.
  ///
  /// In en, this message translates to:
  /// **'Add event'**
  String get addEvent;

  /// No description provided for @noEvents.
  ///
  /// In en, this message translates to:
  /// **'No events planned.'**
  String get noEvents;

  /// No description provided for @weeklyGoal.
  ///
  /// In en, this message translates to:
  /// **'Weekly goal'**
  String get weeklyGoal;

  /// No description provided for @claimReward.
  ///
  /// In en, this message translates to:
  /// **'Claim weekly reward'**
  String get claimReward;

  /// No description provided for @joinFamily.
  ///
  /// In en, this message translates to:
  /// **'Ask to join'**
  String get joinFamily;

  /// No description provided for @leaveFamilyTitle.
  ///
  /// In en, this message translates to:
  /// **'Leave this family?'**
  String get leaveFamilyTitle;

  /// No description provided for @hostCenter.
  ///
  /// In en, this message translates to:
  /// **'Host and agency'**
  String get hostCenter;

  /// No description provided for @hosts.
  ///
  /// In en, this message translates to:
  /// **'Hosts'**
  String get hosts;

  /// No description provided for @agency.
  ///
  /// In en, this message translates to:
  /// **'Agency'**
  String get agency;

  /// No description provided for @hostIntro.
  ///
  /// In en, this message translates to:
  /// **'Verified hosts get daily tasks, monthly targets and salary. Tell us what you do on the mic.'**
  String get hostIntro;

  /// No description provided for @talent.
  ///
  /// In en, this message translates to:
  /// **'Your talent'**
  String get talent;

  /// No description provided for @agencyCodeOptional.
  ///
  /// In en, this message translates to:
  /// **'Agency code (optional)'**
  String get agencyCodeOptional;

  /// No description provided for @adultConfirm.
  ///
  /// In en, this message translates to:
  /// **'I am 18 or older.'**
  String get adultConfirm;

  /// No description provided for @micTime.
  ///
  /// In en, this message translates to:
  /// **'Mic time'**
  String get micTime;

  /// No description provided for @giftEarnings.
  ///
  /// In en, this message translates to:
  /// **'Gift earnings'**
  String get giftEarnings;

  /// No description provided for @monthlyTargets.
  ///
  /// In en, this message translates to:
  /// **'Monthly targets'**
  String get monthlyTargets;

  /// No description provided for @targetLine.
  ///
  /// In en, this message translates to:
  /// **'{h} hours and {d} diamonds'**
  String targetLine(int h, String d);

  /// No description provided for @salary.
  ///
  /// In en, this message translates to:
  /// **'Salary'**
  String get salary;

  /// No description provided for @salaryRecords.
  ///
  /// In en, this message translates to:
  /// **'Salary records'**
  String get salaryRecords;

  /// No description provided for @noRecords.
  ///
  /// In en, this message translates to:
  /// **'No records yet.'**
  String get noRecords;

  /// No description provided for @agencyIntro.
  ///
  /// In en, this message translates to:
  /// **'Agencies recruit hosts and earn commission on their gifts. An admin reviews every agency.'**
  String get agencyIntro;

  /// No description provided for @agencyName.
  ///
  /// In en, this message translates to:
  /// **'Agency name'**
  String get agencyName;

  /// No description provided for @cnicLast4.
  ///
  /// In en, this message translates to:
  /// **'Last 4 digits of CNIC'**
  String get cnicLast4;

  /// No description provided for @registerAgency.
  ///
  /// In en, this message translates to:
  /// **'Register agency'**
  String get registerAgency;

  /// No description provided for @agencyCode.
  ///
  /// In en, this message translates to:
  /// **'Agency code'**
  String get agencyCode;

  /// No description provided for @hostCount.
  ///
  /// In en, this message translates to:
  /// **'{n,plural, =1{1 host} other{{n} hosts}}'**
  String hostCount(int n);

  /// No description provided for @commission.
  ///
  /// In en, this message translates to:
  /// **'Commission'**
  String get commission;

  /// No description provided for @noHosts.
  ///
  /// In en, this message translates to:
  /// **'No hosts yet. Share your agency code.'**
  String get noHosts;

  /// No description provided for @removeHostTitle.
  ///
  /// In en, this message translates to:
  /// **'Remove this host from your agency?'**
  String get removeHostTitle;

  /// No description provided for @rewards.
  ///
  /// In en, this message translates to:
  /// **'Rewards'**
  String get rewards;

  /// No description provided for @luckyWheel.
  ///
  /// In en, this message translates to:
  /// **'Lucky wheel'**
  String get luckyWheel;

  /// No description provided for @freeSpin.
  ///
  /// In en, this message translates to:
  /// **'One free spin every day'**
  String get freeSpin;

  /// No description provided for @spin.
  ///
  /// In en, this message translates to:
  /// **'Spin'**
  String get spin;

  /// No description provided for @comeTomorrow.
  ///
  /// In en, this message translates to:
  /// **'Come back tomorrow'**
  String get comeTomorrow;

  /// No description provided for @wonPoints.
  ///
  /// In en, this message translates to:
  /// **'You won {n} points!'**
  String wonPoints(int n);

  /// No description provided for @noLuck.
  ///
  /// In en, this message translates to:
  /// **'No prize this time.'**
  String get noLuck;

  /// No description provided for @dailyTasks.
  ///
  /// In en, this message translates to:
  /// **'Daily tasks'**
  String get dailyTasks;

  /// No description provided for @claim.
  ///
  /// In en, this message translates to:
  /// **'Claim'**
  String get claim;

  /// No description provided for @plusPoints.
  ///
  /// In en, this message translates to:
  /// **'+{n} points'**
  String plusPoints(int n);

  /// No description provided for @taskCheckin.
  ///
  /// In en, this message translates to:
  /// **'Check in today'**
  String get taskCheckin;

  /// No description provided for @taskJoin.
  ///
  /// In en, this message translates to:
  /// **'Join {n} rooms'**
  String taskJoin(int n);

  /// No description provided for @taskMic.
  ///
  /// In en, this message translates to:
  /// **'Spend {n} minutes on the mic'**
  String taskMic(int n);

  /// No description provided for @taskGift.
  ///
  /// In en, this message translates to:
  /// **'Send {n} gift'**
  String taskGift(int n);

  /// No description provided for @taskReceive.
  ///
  /// In en, this message translates to:
  /// **'Receive {n} gifts'**
  String taskReceive(int n);

  /// No description provided for @games.
  ///
  /// In en, this message translates to:
  /// **'Games'**
  String get games;

  /// No description provided for @ludo.
  ///
  /// In en, this message translates to:
  /// **'Ludo'**
  String get ludo;

  /// No description provided for @rangCards.
  ///
  /// In en, this message translates to:
  /// **'Rang Cards'**
  String get rangCards;

  /// No description provided for @domino.
  ///
  /// In en, this message translates to:
  /// **'Domino'**
  String get domino;

  /// No description provided for @truthDare.
  ///
  /// In en, this message translates to:
  /// **'Truth & Dare'**
  String get truthDare;

  /// No description provided for @gamesOpenHint.
  ///
  /// In en, this message translates to:
  /// **'Create a table or join one below. All games are free.'**
  String get gamesOpenHint;

  /// No description provided for @gamesRoomHint.
  ///
  /// In en, this message translates to:
  /// **'Only people in this room can join these tables.'**
  String get gamesRoomHint;

  /// No description provided for @openTables.
  ///
  /// In en, this message translates to:
  /// **'Open tables'**
  String get openTables;

  /// No description provided for @noTables.
  ///
  /// In en, this message translates to:
  /// **'No open tables.'**
  String get noTables;

  /// No description provided for @waitingPlayers.
  ///
  /// In en, this message translates to:
  /// **'{n} of {max} players are here'**
  String waitingPlayers(int n, int max);

  /// No description provided for @startGame.
  ///
  /// In en, this message translates to:
  /// **'Start game'**
  String get startGame;

  /// No description provided for @gameOver.
  ///
  /// In en, this message translates to:
  /// **'This game has ended.'**
  String get gameOver;

  /// No description provided for @gameDraw.
  ///
  /// In en, this message translates to:
  /// **'No winner this time'**
  String get gameDraw;

  /// No description provided for @winner.
  ///
  /// In en, this message translates to:
  /// **'{name} wins!'**
  String winner(String name);

  /// No description provided for @leaveGameTitle.
  ///
  /// In en, this message translates to:
  /// **'Leave now? The game will end.'**
  String get leaveGameTitle;

  /// No description provided for @yourTurn.
  ///
  /// In en, this message translates to:
  /// **'Your turn'**
  String get yourTurn;

  /// No description provided for @turnOf.
  ///
  /// In en, this message translates to:
  /// **'{name}’s turn'**
  String turnOf(String name);

  /// No description provided for @skipPlayer.
  ///
  /// In en, this message translates to:
  /// **'Skip player'**
  String get skipPlayer;

  /// No description provided for @roll.
  ///
  /// In en, this message translates to:
  /// **'Roll'**
  String get roll;

  /// No description provided for @pickToken.
  ///
  /// In en, this message translates to:
  /// **'Choose a token'**
  String get pickToken;

  /// No description provided for @stock.
  ///
  /// In en, this message translates to:
  /// **'Tiles left'**
  String get stock;

  /// No description provided for @drawTile.
  ///
  /// In en, this message translates to:
  /// **'Draw a tile'**
  String get drawTile;

  /// No description provided for @drawCard.
  ///
  /// In en, this message translates to:
  /// **'Draw a card'**
  String get drawCard;

  /// No description provided for @pass.
  ///
  /// In en, this message translates to:
  /// **'Pass'**
  String get pass;

  /// No description provided for @whichEnd.
  ///
  /// In en, this message translates to:
  /// **'Which end?'**
  String get whichEnd;

  /// No description provided for @firstEnd.
  ///
  /// In en, this message translates to:
  /// **'Left'**
  String get firstEnd;

  /// No description provided for @lastEnd.
  ///
  /// In en, this message translates to:
  /// **'Right'**
  String get lastEnd;

  /// No description provided for @chooseColor.
  ///
  /// In en, this message translates to:
  /// **'Choose a colour'**
  String get chooseColor;

  /// No description provided for @chooseTruthDare.
  ///
  /// In en, this message translates to:
  /// **'Truth or dare?'**
  String get chooseTruthDare;

  /// No description provided for @truth.
  ///
  /// In en, this message translates to:
  /// **'Truth'**
  String get truth;

  /// No description provided for @dare.
  ///
  /// In en, this message translates to:
  /// **'Dare'**
  String get dare;

  /// No description provided for @profile.
  ///
  /// In en, this message translates to:
  /// **'Profile'**
  String get profile;

  /// No description provided for @editProfile.
  ///
  /// In en, this message translates to:
  /// **'Edit profile'**
  String get editProfile;

  /// No description provided for @displayName.
  ///
  /// In en, this message translates to:
  /// **'Display name'**
  String get displayName;

  /// No description provided for @username.
  ///
  /// In en, this message translates to:
  /// **'Username'**
  String get username;

  /// No description provided for @bio.
  ///
  /// In en, this message translates to:
  /// **'Bio'**
  String get bio;

  /// No description provided for @gender.
  ///
  /// In en, this message translates to:
  /// **'Gender'**
  String get gender;

  /// No description provided for @male.
  ///
  /// In en, this message translates to:
  /// **'Male'**
  String get male;

  /// No description provided for @female.
  ///
  /// In en, this message translates to:
  /// **'Female'**
  String get female;

  /// No description provided for @other.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get other;

  /// No description provided for @notSay.
  ///
  /// In en, this message translates to:
  /// **'Prefer not to say'**
  String get notSay;

  /// No description provided for @country.
  ///
  /// In en, this message translates to:
  /// **'Country'**
  String get country;

  /// No description provided for @copied.
  ///
  /// In en, this message translates to:
  /// **'ID copied'**
  String get copied;

  /// No description provided for @addFriend.
  ///
  /// In en, this message translates to:
  /// **'Add friend'**
  String get addFriend;

  /// No description provided for @message.
  ///
  /// In en, this message translates to:
  /// **'Message'**
  String get message;

  /// No description provided for @block.
  ///
  /// In en, this message translates to:
  /// **'Block'**
  String get block;

  /// No description provided for @unblock.
  ///
  /// In en, this message translates to:
  /// **'Unblock'**
  String get unblock;

  /// No description provided for @blockTitle.
  ///
  /// In en, this message translates to:
  /// **'Block {name}?'**
  String blockTitle(String name);

  /// No description provided for @blockBody.
  ///
  /// In en, this message translates to:
  /// **'They cannot message, follow or add you, and you will not see their messages.'**
  String get blockBody;

  /// No description provided for @settings.
  ///
  /// In en, this message translates to:
  /// **'Settings'**
  String get settings;

  /// No description provided for @language.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get language;

  /// No description provided for @blockedUsers.
  ///
  /// In en, this message translates to:
  /// **'Blocked people'**
  String get blockedUsers;

  /// No description provided for @noBlocked.
  ///
  /// In en, this message translates to:
  /// **'You have not blocked anyone.'**
  String get noBlocked;

  /// No description provided for @privacyPolicy.
  ///
  /// In en, this message translates to:
  /// **'Privacy'**
  String get privacyPolicy;

  /// No description provided for @privacySummary.
  ///
  /// In en, this message translates to:
  /// **'We store your profile, rooms, messages, moments and coin history to run the app. Voice in rooms is live and is not recorded by us. Only you, the other person and the server can access private messages. Withdrawal details are seen only by you, the assigned seller and admins. Deleting your account removes your profile, posts, chats and photos; money records are kept without your name.'**
  String get privacySummary;

  /// No description provided for @communityRules.
  ///
  /// In en, this message translates to:
  /// **'Community rules'**
  String get communityRules;

  /// No description provided for @rulesText.
  ///
  /// In en, this message translates to:
  /// **'Respect everyone. No harassment, hate, sexual content, threats, fraud or gambling. Never share OTPs or PINs. Play only music you have the right to use. You must be 18 or older. Report anything unsafe.'**
  String get rulesText;

  /// No description provided for @readFull.
  ///
  /// In en, this message translates to:
  /// **'Read the full version'**
  String get readFull;

  /// No description provided for @licenses.
  ///
  /// In en, this message translates to:
  /// **'Open source licences'**
  String get licenses;

  /// No description provided for @deleteAccount.
  ///
  /// In en, this message translates to:
  /// **'Delete account'**
  String get deleteAccount;

  /// No description provided for @deleteBody.
  ///
  /// In en, this message translates to:
  /// **'Your profile, posts, chats, coins and diamonds will be removed permanently.'**
  String get deleteBody;

  /// No description provided for @typeDelete.
  ///
  /// In en, this message translates to:
  /// **'Type DELETE to confirm'**
  String get typeDelete;

  /// No description provided for @admin.
  ///
  /// In en, this message translates to:
  /// **'Admin dashboard'**
  String get admin;

  /// No description provided for @users.
  ///
  /// In en, this message translates to:
  /// **'Users'**
  String get users;

  /// No description provided for @reports.
  ///
  /// In en, this message translates to:
  /// **'Reports'**
  String get reports;

  /// No description provided for @rooms.
  ///
  /// In en, this message translates to:
  /// **'Rooms'**
  String get rooms;

  /// No description provided for @auditLog.
  ///
  /// In en, this message translates to:
  /// **'Audit log'**
  String get auditLog;

  /// No description provided for @searchUserHint.
  ///
  /// In en, this message translates to:
  /// **'User ID or username'**
  String get searchUserHint;

  /// No description provided for @adjustWallet.
  ///
  /// In en, this message translates to:
  /// **'Adjust wallet'**
  String get adjustWallet;

  /// No description provided for @amountSigned.
  ///
  /// In en, this message translates to:
  /// **'Amount (use minus to deduct)'**
  String get amountSigned;

  /// No description provided for @setRole.
  ///
  /// In en, this message translates to:
  /// **'Set role: {role}'**
  String setRole(String role);

  /// No description provided for @noReports.
  ///
  /// In en, this message translates to:
  /// **'No open reports.'**
  String get noReports;

  /// No description provided for @hidePost.
  ///
  /// In en, this message translates to:
  /// **'Hide post'**
  String get hidePost;

  /// No description provided for @actionTaken.
  ///
  /// In en, this message translates to:
  /// **'Action taken'**
  String get actionTaken;

  /// No description provided for @prepareSalaries.
  ///
  /// In en, this message translates to:
  /// **'Prepare salaries'**
  String get prepareSalaries;

  /// No description provided for @monthFormat.
  ///
  /// In en, this message translates to:
  /// **'Month (YYYY-MM)'**
  String get monthFormat;

  /// No description provided for @loadDefaults.
  ///
  /// In en, this message translates to:
  /// **'Load default gifts'**
  String get loadDefaults;

  /// No description provided for @addTrack.
  ///
  /// In en, this message translates to:
  /// **'Add licensed track'**
  String get addTrack;

  /// No description provided for @trackTitle.
  ///
  /// In en, this message translates to:
  /// **'Song title'**
  String get trackTitle;

  /// No description provided for @artist.
  ///
  /// In en, this message translates to:
  /// **'Artist'**
  String get artist;

  /// No description provided for @audioUrl.
  ///
  /// In en, this message translates to:
  /// **'Audio URL (https)'**
  String get audioUrl;

  /// No description provided for @licenceProof.
  ///
  /// In en, this message translates to:
  /// **'Licence and proof'**
  String get licenceProof;

  /// No description provided for @paymentMode.
  ///
  /// In en, this message translates to:
  /// **'Payment mode'**
  String get paymentMode;

  /// No description provided for @legalApproved.
  ///
  /// In en, this message translates to:
  /// **'Legal and merchant approval recorded'**
  String get legalApproved;

  /// No description provided for @coinTrading.
  ///
  /// In en, this message translates to:
  /// **'Coin seller trading'**
  String get coinTrading;

  /// No description provided for @rates.
  ///
  /// In en, this message translates to:
  /// **'Rates and limits'**
  String get rates;

  /// No description provided for @riskTitle.
  ///
  /// In en, this message translates to:
  /// **'Turn on real-money feature?'**
  String get riskTitle;

  /// No description provided for @riskBody.
  ///
  /// In en, this message translates to:
  /// **'Do this only after legal review, merchant approval and enough cash to pay withdrawals.'**
  String get riskBody;

  /// No description provided for @economyNote.
  ///
  /// In en, this message translates to:
  /// **'2,000,000 coins = 1 USD = 280 PKR is a proposal, not a promise. Host share, agency commission, payment fees and exchange rate changes all come out of the same dollar.'**
  String get economyNote;

  /// No description provided for @errorOffline.
  ///
  /// In en, this message translates to:
  /// **'Could not reach the server. Check your internet connection.'**
  String get errorOffline;

  /// No description provided for @errorCode.
  ///
  /// In en, this message translates to:
  /// **'The code is wrong or has expired.'**
  String get errorCode;

  /// No description provided for @errorUsername.
  ///
  /// In en, this message translates to:
  /// **'That username is taken.'**
  String get errorUsername;

  /// No description provided for @errorWithdrawalOpen.
  ///
  /// In en, this message translates to:
  /// **'Finish or cancel your withdrawal first.'**
  String get errorWithdrawalOpen;

  /// No description provided for @connecting.
  ///
  /// In en, this message translates to:
  /// **'Connecting to the server. The first time can take a minute.'**
  String get connecting;

  /// No description provided for @noSignIn.
  ///
  /// In en, this message translates to:
  /// **'Sign-in is not set up on this server yet.'**
  String get noSignIn;

  /// No description provided for @purchasedCoins.
  ///
  /// In en, this message translates to:
  /// **'Coins'**
  String get purchasedCoins;

  /// No description provided for @eligibleEarnings.
  ///
  /// In en, this message translates to:
  /// **'Diamonds'**
  String get eligibleEarnings;

  /// No description provided for @pendingEarnings.
  ///
  /// In en, this message translates to:
  /// **'Pending diamonds'**
  String get pendingEarnings;

  /// No description provided for @reservedWithdrawal.
  ///
  /// In en, this message translates to:
  /// **'Reserved for withdrawal'**
  String get reservedWithdrawal;

  /// No description provided for @coinsNote.
  ///
  /// In en, this message translates to:
  /// **'For gifts and purchases in the app. They cannot be withdrawn.'**
  String get coinsNote;

  /// No description provided for @earningsNote.
  ///
  /// In en, this message translates to:
  /// **'Earned from gifts and approved activity. Only diamonds can be withdrawn.'**
  String get earningsNote;

  /// No description provided for @loadMore.
  ///
  /// In en, this message translates to:
  /// **'Show more'**
  String get loadMore;

  /// No description provided for @welcomeName.
  ///
  /// In en, this message translates to:
  /// **'Salam, {value}'**
  String welcomeName(String value);

  /// No description provided for @txRefund.
  ///
  /// In en, this message translates to:
  /// **'Refund'**
  String get txRefund;

  /// No description provided for @txRelease.
  ///
  /// In en, this message translates to:
  /// **'Earnings released'**
  String get txRelease;

  /// No description provided for @txHostReward.
  ///
  /// In en, this message translates to:
  /// **'Host reward'**
  String get txHostReward;

  /// No description provided for @txSellerStock.
  ///
  /// In en, this message translates to:
  /// **'Seller stock'**
  String get txSellerStock;

  /// No description provided for @txMembership.
  ///
  /// In en, this message translates to:
  /// **'VIP or SVIP membership'**
  String get txMembership;

  /// No description provided for @txItem.
  ///
  /// In en, this message translates to:
  /// **'Item purchase'**
  String get txItem;

  /// No description provided for @txGame.
  ///
  /// In en, this message translates to:
  /// **'Game reward'**
  String get txGame;

  /// No description provided for @txEvent.
  ///
  /// In en, this message translates to:
  /// **'Event reward'**
  String get txEvent;

  /// No description provided for @txPromo.
  ///
  /// In en, this message translates to:
  /// **'Promotion'**
  String get txPromo;

  /// No description provided for @myRooms.
  ///
  /// In en, this message translates to:
  /// **'My rooms'**
  String get myRooms;

  /// No description provided for @roomIdle.
  ///
  /// In en, this message translates to:
  /// **'Closed now'**
  String get roomIdle;

  /// No description provided for @micPermission.
  ///
  /// In en, this message translates to:
  /// **'Who may take the mic'**
  String get micPermission;

  /// No description provided for @micOpen.
  ///
  /// In en, this message translates to:
  /// **'Anyone'**
  String get micOpen;

  /// No description provided for @micByRequest.
  ///
  /// In en, this message translates to:
  /// **'Ask first'**
  String get micByRequest;

  /// No description provided for @micByInvite.
  ///
  /// In en, this message translates to:
  /// **'Moderators choose'**
  String get micByInvite;

  /// No description provided for @askMic.
  ///
  /// In en, this message translates to:
  /// **'Ask for the mic'**
  String get askMic;

  /// No description provided for @cancelMicRequest.
  ///
  /// In en, this message translates to:
  /// **'Cancel my mic request'**
  String get cancelMicRequest;

  /// No description provided for @micAsked.
  ///
  /// In en, this message translates to:
  /// **'Request sent. A moderator will answer.'**
  String get micAsked;

  /// No description provided for @micChosen.
  ///
  /// In en, this message translates to:
  /// **'In this room moderators choose who speaks.'**
  String get micChosen;

  /// No description provided for @micRequests.
  ///
  /// In en, this message translates to:
  /// **'Mic requests'**
  String get micRequests;

  /// No description provided for @moderator.
  ///
  /// In en, this message translates to:
  /// **'Moderator'**
  String get moderator;

  /// No description provided for @makeModerator.
  ///
  /// In en, this message translates to:
  /// **'Make moderator'**
  String get makeModerator;

  /// No description provided for @removeModerator.
  ///
  /// In en, this message translates to:
  /// **'Remove as moderator'**
  String get removeModerator;

  /// No description provided for @stopChat.
  ///
  /// In en, this message translates to:
  /// **'Stop messages'**
  String get stopChat;

  /// No description provided for @allowChat.
  ///
  /// In en, this message translates to:
  /// **'Allow messages'**
  String get allowChat;

  /// No description provided for @invitePerson.
  ///
  /// In en, this message translates to:
  /// **'Invite by user ID'**
  String get invitePerson;

  /// No description provided for @keptOut.
  ///
  /// In en, this message translates to:
  /// **'Removed people'**
  String get keptOut;

  /// No description provided for @liveReconnecting.
  ///
  /// In en, this message translates to:
  /// **'Connection lost. Reconnecting…'**
  String get liveReconnecting;

  /// No description provided for @voiceOff.
  ///
  /// In en, this message translates to:
  /// **'Voice is not set up on this server yet. Chat and mic seats work.'**
  String get voiceOff;

  /// No description provided for @voiceNoMic.
  ///
  /// In en, this message translates to:
  /// **'Allow the microphone in your phone settings to speak.'**
  String get voiceNoMic;

  /// No description provided for @leftKicked.
  ///
  /// In en, this message translates to:
  /// **'A moderator removed you from this room.'**
  String get leftKicked;

  /// No description provided for @leftClosed.
  ///
  /// In en, this message translates to:
  /// **'The owner closed this room.'**
  String get leftClosed;

  /// No description provided for @leftLocked.
  ///
  /// In en, this message translates to:
  /// **'Mehfil Live locked this room.'**
  String get leftLocked;

  /// No description provided for @leftElsewhere.
  ///
  /// In en, this message translates to:
  /// **'You entered another room on another phone.'**
  String get leftElsewhere;

  /// No description provided for @leftBlocked.
  ///
  /// In en, this message translates to:
  /// **'Your account may not use rooms right now.'**
  String get leftBlocked;

  /// No description provided for @errorRoomPassword.
  ///
  /// In en, this message translates to:
  /// **'Wrong room password.'**
  String get errorRoomPassword;

  /// No description provided for @errorRoomInvite.
  ///
  /// In en, this message translates to:
  /// **'This room is only for invited people.'**
  String get errorRoomInvite;

  /// No description provided for @errorRoomNotOpen.
  ///
  /// In en, this message translates to:
  /// **'The owner has not opened this room yet.'**
  String get errorRoomNotOpen;

  /// No description provided for @errorRoomFull.
  ///
  /// In en, this message translates to:
  /// **'This room is full.'**
  String get errorRoomFull;

  /// No description provided for @errorRoomExists.
  ///
  /// In en, this message translates to:
  /// **'You already have a room.'**
  String get errorRoomExists;

  /// No description provided for @errorSeatTaken.
  ///
  /// In en, this message translates to:
  /// **'Somebody is already using this mic.'**
  String get errorSeatTaken;

  /// No description provided for @errorNoSeat.
  ///
  /// In en, this message translates to:
  /// **'All mics are in use.'**
  String get errorNoSeat;

  /// No description provided for @errorSeatLocked.
  ///
  /// In en, this message translates to:
  /// **'This mic is locked.'**
  String get errorSeatLocked;

  /// No description provided for @errorSeatReserved.
  ///
  /// In en, this message translates to:
  /// **'This mic is for the room owner.'**
  String get errorSeatReserved;

  /// No description provided for @errorSeatsBusy.
  ///
  /// In en, this message translates to:
  /// **'Clear the last mics first.'**
  String get errorSeatsBusy;

  /// No description provided for @errorMutedByModerator.
  ///
  /// In en, this message translates to:
  /// **'A moderator muted your mic.'**
  String get errorMutedByModerator;

  /// No description provided for @errorChatMuted.
  ///
  /// In en, this message translates to:
  /// **'A moderator stopped your messages in this room.'**
  String get errorChatMuted;

  /// No description provided for @errorWords.
  ///
  /// In en, this message translates to:
  /// **'Please choose different words.'**
  String get errorWords;

  /// No description provided for @support.
  ///
  /// In en, this message translates to:
  /// **'Help and support'**
  String get support;

  /// No description provided for @askHelp.
  ///
  /// In en, this message translates to:
  /// **'Ask for help'**
  String get askHelp;

  /// No description provided for @noTickets.
  ///
  /// In en, this message translates to:
  /// **'You have not asked for help yet.'**
  String get noTickets;

  /// No description provided for @ticketSubject.
  ///
  /// In en, this message translates to:
  /// **'Subject'**
  String get ticketSubject;

  /// No description provided for @ticketAbout.
  ///
  /// In en, this message translates to:
  /// **'What is it about?'**
  String get ticketAbout;

  /// No description provided for @ticketMessage.
  ///
  /// In en, this message translates to:
  /// **'Describe the problem'**
  String get ticketMessage;

  /// No description provided for @ticketReference.
  ///
  /// In en, this message translates to:
  /// **'Payment reference (optional)'**
  String get ticketReference;

  /// No description provided for @ticketWarning.
  ///
  /// In en, this message translates to:
  /// **'Never send a password or sign-in code. Our team will not ask for them.'**
  String get ticketWarning;

  /// No description provided for @catGeneral.
  ///
  /// In en, this message translates to:
  /// **'General'**
  String get catGeneral;

  /// No description provided for @catAccount.
  ///
  /// In en, this message translates to:
  /// **'Account'**
  String get catAccount;

  /// No description provided for @catRecharge.
  ///
  /// In en, this message translates to:
  /// **'Buying coins'**
  String get catRecharge;

  /// No description provided for @catWithdrawal.
  ///
  /// In en, this message translates to:
  /// **'Withdrawal'**
  String get catWithdrawal;

  /// No description provided for @catGifts.
  ///
  /// In en, this message translates to:
  /// **'Gifts'**
  String get catGifts;

  /// No description provided for @catRooms.
  ///
  /// In en, this message translates to:
  /// **'Rooms'**
  String get catRooms;

  /// No description provided for @catSeller.
  ///
  /// In en, this message translates to:
  /// **'Coin seller'**
  String get catSeller;

  /// No description provided for @catHostAgency.
  ///
  /// In en, this message translates to:
  /// **'Host or agency'**
  String get catHostAgency;

  /// No description provided for @catTechnical.
  ///
  /// In en, this message translates to:
  /// **'App problem'**
  String get catTechnical;

  /// No description provided for @addPicture.
  ///
  /// In en, this message translates to:
  /// **'Add picture'**
  String get addPicture;

  /// No description provided for @removePicture.
  ///
  /// In en, this message translates to:
  /// **'Remove picture'**
  String get removePicture;

  /// No description provided for @picture.
  ///
  /// In en, this message translates to:
  /// **'Picture'**
  String get picture;

  /// No description provided for @ticketSent.
  ///
  /// In en, this message translates to:
  /// **'Sent. We will answer here.'**
  String get ticketSent;

  /// No description provided for @stOpen.
  ///
  /// In en, this message translates to:
  /// **'Sent'**
  String get stOpen;

  /// No description provided for @stWorking.
  ///
  /// In en, this message translates to:
  /// **'In progress'**
  String get stWorking;

  /// No description provided for @stWaiting.
  ///
  /// In en, this message translates to:
  /// **'Your answer is needed'**
  String get stWaiting;

  /// No description provided for @stResolved.
  ///
  /// In en, this message translates to:
  /// **'Solved'**
  String get stResolved;

  /// No description provided for @stClosed.
  ///
  /// In en, this message translates to:
  /// **'Closed'**
  String get stClosed;

  /// No description provided for @stReceived.
  ///
  /// In en, this message translates to:
  /// **'Received'**
  String get stReceived;

  /// No description provided for @stReview.
  ///
  /// In en, this message translates to:
  /// **'Being reviewed'**
  String get stReview;

  /// No description provided for @stReviewed.
  ///
  /// In en, this message translates to:
  /// **'Reviewed'**
  String get stReviewed;

  /// No description provided for @supportTeam.
  ///
  /// In en, this message translates to:
  /// **'Mehfil Live support'**
  String get supportTeam;

  /// No description provided for @problemSolved.
  ///
  /// In en, this message translates to:
  /// **'My problem is solved'**
  String get problemSolved;

  /// No description provided for @ticketReopens.
  ///
  /// In en, this message translates to:
  /// **'Writing here opens the request again.'**
  String get ticketReopens;

  /// No description provided for @writeAnswer.
  ///
  /// In en, this message translates to:
  /// **'Write a message'**
  String get writeAnswer;

  /// No description provided for @myReports.
  ///
  /// In en, this message translates to:
  /// **'My reports'**
  String get myReports;

  /// No description provided for @noReportsYet.
  ///
  /// In en, this message translates to:
  /// **'You have not reported anything.'**
  String get noReportsYet;

  /// No description provided for @reportDetails.
  ///
  /// In en, this message translates to:
  /// **'Tell us more (optional)'**
  String get reportDetails;

  /// No description provided for @reportPrivate.
  ///
  /// In en, this message translates to:
  /// **'The person will not be told who reported them.'**
  String get reportPrivate;

  /// No description provided for @kindPerson.
  ///
  /// In en, this message translates to:
  /// **'A person'**
  String get kindPerson;

  /// No description provided for @kindRoom.
  ///
  /// In en, this message translates to:
  /// **'A room'**
  String get kindRoom;

  /// No description provided for @kindMessage.
  ///
  /// In en, this message translates to:
  /// **'A message'**
  String get kindMessage;

  /// No description provided for @kindPayment.
  ///
  /// In en, this message translates to:
  /// **'A payment'**
  String get kindPayment;

  /// No description provided for @kindFamily.
  ///
  /// In en, this message translates to:
  /// **'A family'**
  String get kindFamily;

  /// No description provided for @errorReported.
  ///
  /// In en, this message translates to:
  /// **'You already reported this. We are looking into it.'**
  String get errorReported;

  /// No description provided for @errorReportSelf.
  ///
  /// In en, this message translates to:
  /// **'You cannot report yourself.'**
  String get errorReportSelf;

  /// No description provided for @errorManyTickets.
  ///
  /// In en, this message translates to:
  /// **'You have 5 open requests. Please write in one of them.'**
  String get errorManyTickets;

  /// No description provided for @errorTicketClosed.
  ///
  /// In en, this message translates to:
  /// **'This request is closed. Please open a new one.'**
  String get errorTicketClosed;

  /// No description provided for @errorPicture.
  ///
  /// In en, this message translates to:
  /// **'This picture could not be used. Please choose another.'**
  String get errorPicture;

  /// No description provided for @errorPictureLarge.
  ///
  /// In en, this message translates to:
  /// **'This picture is too large.'**
  String get errorPictureLarge;

  /// No description provided for @errorCoins.
  ///
  /// In en, this message translates to:
  /// **'Not enough balance.'**
  String get errorCoins;

  /// No description provided for @errorPrice.
  ///
  /// In en, this message translates to:
  /// **'The price has changed. Please check it again.'**
  String get errorPrice;

  /// No description provided for @vipTitle.
  ///
  /// In en, this message translates to:
  /// **'VIP and SVIP'**
  String get vipTitle;

  /// No description provided for @store.
  ///
  /// In en, this message translates to:
  /// **'Store'**
  String get store;

  /// No description provided for @bag.
  ///
  /// In en, this message translates to:
  /// **'My bag'**
  String get bag;

  /// No description provided for @levelsClosed.
  ///
  /// In en, this message translates to:
  /// **'No {track} level is on sale yet.'**
  String levelsClosed(String track);

  /// No description provided for @levelNone.
  ///
  /// In en, this message translates to:
  /// **'You have no {track} level'**
  String levelNone(String track);

  /// No description provided for @levelUntil.
  ///
  /// In en, this message translates to:
  /// **'Until {date}'**
  String levelUntil(String date);

  /// No description provided for @forDays.
  ///
  /// In en, this message translates to:
  /// **'{n} days'**
  String forDays(int n);

  /// No description provided for @forever.
  ///
  /// In en, this message translates to:
  /// **'Permanent'**
  String get forever;

  /// No description provided for @join.
  ///
  /// In en, this message translates to:
  /// **'Join'**
  String get join;

  /// No description provided for @renew.
  ///
  /// In en, this message translates to:
  /// **'Renew'**
  String get renew;

  /// No description provided for @levelCost.
  ///
  /// In en, this message translates to:
  /// **'{coins} coins are taken from your Purchased Coins for {n} days.'**
  String levelCost(String coins, int n);

  /// No description provided for @itemCostForever.
  ///
  /// In en, this message translates to:
  /// **'{coins} coins are taken from your Purchased Coins. The item is yours for good.'**
  String itemCostForever(String coins);

  /// No description provided for @levelHigher.
  ///
  /// In en, this message translates to:
  /// **'The new level starts now at its full price. Time left on your present level keeps running beside it.'**
  String get levelHigher;

  /// No description provided for @levelDone.
  ///
  /// In en, this message translates to:
  /// **'Your membership is active. Its items are in your bag.'**
  String get levelDone;

  /// No description provided for @levelOwned.
  ///
  /// In en, this message translates to:
  /// **'This level can be bought again after it ends.'**
  String get levelOwned;

  /// No description provided for @levelLower.
  ///
  /// In en, this message translates to:
  /// **'You already have a higher level.'**
  String get levelLower;

  /// No description provided for @levelLocked.
  ///
  /// In en, this message translates to:
  /// **'You do not meet the conditions yet.'**
  String get levelLocked;

  /// No description provided for @needCoins.
  ///
  /// In en, this message translates to:
  /// **'Spend {coins} coins in the app. You have spent {spent}.'**
  String needCoins(String coins, String spent);

  /// No description provided for @needLevel.
  ///
  /// In en, this message translates to:
  /// **'Needs {level}'**
  String needLevel(String level);

  /// No description provided for @needGlory.
  ///
  /// In en, this message translates to:
  /// **'Needs a complete Golden Glory collection'**
  String get needGlory;

  /// No description provided for @givesGoldName.
  ///
  /// In en, this message translates to:
  /// **'Gold name in rooms'**
  String get givesGoldName;

  /// No description provided for @givesFirst.
  ///
  /// In en, this message translates to:
  /// **'First among the guests in the room list'**
  String get givesFirst;

  /// No description provided for @givesFullRooms.
  ///
  /// In en, this message translates to:
  /// **'Enter rooms that are full'**
  String get givesFullRooms;

  /// No description provided for @givesModerators.
  ///
  /// In en, this message translates to:
  /// **'{n} more moderators in your own room'**
  String givesModerators(int n);

  /// No description provided for @frame.
  ///
  /// In en, this message translates to:
  /// **'Frame'**
  String get frame;

  /// No description provided for @badge.
  ///
  /// In en, this message translates to:
  /// **'Badge'**
  String get badge;

  /// No description provided for @entrance.
  ///
  /// In en, this message translates to:
  /// **'Entrance'**
  String get entrance;

  /// No description provided for @frames.
  ///
  /// In en, this message translates to:
  /// **'Avatar frames'**
  String get frames;

  /// No description provided for @badges.
  ///
  /// In en, this message translates to:
  /// **'Badges'**
  String get badges;

  /// No description provided for @entrances.
  ///
  /// In en, this message translates to:
  /// **'Entry effects'**
  String get entrances;

  /// No description provided for @storeEmpty.
  ///
  /// In en, this message translates to:
  /// **'Nothing is for sale here yet.'**
  String get storeEmpty;

  /// No description provided for @itemDone.
  ///
  /// In en, this message translates to:
  /// **'It is in your bag.'**
  String get itemDone;

  /// No description provided for @inBag.
  ///
  /// In en, this message translates to:
  /// **'In your bag'**
  String get inBag;

  /// No description provided for @bagEmpty.
  ///
  /// In en, this message translates to:
  /// **'Your bag is empty.'**
  String get bagEmpty;

  /// No description provided for @wear.
  ///
  /// In en, this message translates to:
  /// **'Wear'**
  String get wear;

  /// No description provided for @takeOff.
  ///
  /// In en, this message translates to:
  /// **'Take off'**
  String get takeOff;

  /// No description provided for @expiredItems.
  ///
  /// In en, this message translates to:
  /// **'Ended'**
  String get expiredItems;

  /// No description provided for @itemEnded.
  ///
  /// In en, this message translates to:
  /// **'Ended {date}'**
  String itemEnded(String date);

  /// No description provided for @itemBought.
  ///
  /// In en, this message translates to:
  /// **'Bought'**
  String get itemBought;

  /// No description provided for @itemPrize.
  ///
  /// In en, this message translates to:
  /// **'Prize'**
  String get itemPrize;

  /// No description provided for @bubbles.
  ///
  /// In en, this message translates to:
  /// **'Chat bubbles'**
  String get bubbles;

  /// No description provided for @profileBanners.
  ///
  /// In en, this message translates to:
  /// **'Banners'**
  String get profileBanners;

  /// No description provided for @nameTags.
  ///
  /// In en, this message translates to:
  /// **'Name tags'**
  String get nameTags;

  /// No description provided for @micWaves.
  ///
  /// In en, this message translates to:
  /// **'Mic waves'**
  String get micWaves;

  /// No description provided for @roomBackgrounds.
  ///
  /// In en, this message translates to:
  /// **'Room backgrounds'**
  String get roomBackgrounds;

  /// No description provided for @bubble.
  ///
  /// In en, this message translates to:
  /// **'Bubble'**
  String get bubble;

  /// No description provided for @storeNote.
  ///
  /// In en, this message translates to:
  /// **'Decorations only. Gifts are in the gift drawer of a room.'**
  String get storeNote;

  /// No description provided for @from.
  ///
  /// In en, this message translates to:
  /// **'From'**
  String get from;

  /// No description provided for @tryOnText.
  ///
  /// In en, this message translates to:
  /// **'Salam everyone!'**
  String get tryOnText;

  /// No description provided for @givesInvisible.
  ///
  /// In en, this message translates to:
  /// **'Come into rooms without being announced'**
  String get givesInvisible;

  /// No description provided for @givesNoKick.
  ///
  /// In en, this message translates to:
  /// **'Nobody can kick you from a room'**
  String get givesNoKick;

  /// No description provided for @givesBanner.
  ///
  /// In en, this message translates to:
  /// **'Your arrival is shown in every room'**
  String get givesBanner;

  /// No description provided for @hiddenEntry.
  ///
  /// In en, this message translates to:
  /// **'Invisible entry'**
  String get hiddenEntry;

  /// No description provided for @hiddenEntryNote.
  ///
  /// In en, this message translates to:
  /// **'You come in without a message or animation. The host and moderators still see you in the list, and everybody does while you are on a mic.'**
  String get hiddenEntryNote;

  /// No description provided for @hiddenNow.
  ///
  /// In en, this message translates to:
  /// **'Invisible'**
  String get hiddenNow;

  /// No description provided for @entryBanner.
  ///
  /// In en, this message translates to:
  /// **'{name} has come into {room}'**
  String entryBanner(String name, String room);

  /// No description provided for @levelColorName.
  ///
  /// In en, this message translates to:
  /// **'Name in the colour of this level'**
  String get levelColorName;

  /// No description provided for @errorOwned.
  ///
  /// In en, this message translates to:
  /// **'You already own this.'**
  String get errorOwned;

  /// No description provided for @errorItemExpired.
  ///
  /// In en, this message translates to:
  /// **'This item has ended.'**
  String get errorItemExpired;

  /// No description provided for @errorNotInRoom.
  ///
  /// In en, this message translates to:
  /// **'Both people must be in the room.'**
  String get errorNotInRoom;

  /// No description provided for @giftsClosed.
  ///
  /// In en, this message translates to:
  /// **'Gifts are closed at the moment.'**
  String get giftsClosed;

  /// No description provided for @giftDone.
  ///
  /// In en, this message translates to:
  /// **'Gift sent'**
  String get giftDone;

  /// No description provided for @giftNobody.
  ///
  /// In en, this message translates to:
  /// **'Nobody else is on a microphone. Tap a person in the people list to send a gift.'**
  String get giftNobody;

  /// No description provided for @sendGift.
  ///
  /// In en, this message translates to:
  /// **'Send a gift'**
  String get sendGift;

  /// No description provided for @goldenGlory.
  ///
  /// In en, this message translates to:
  /// **'Golden Glory'**
  String get goldenGlory;

  /// No description provided for @gloryComplete.
  ///
  /// In en, this message translates to:
  /// **'Golden Glory complete'**
  String get gloryComplete;

  /// No description provided for @bankTransfer.
  ///
  /// In en, this message translates to:
  /// **'Bank transfer'**
  String get bankTransfer;

  /// No description provided for @copy.
  ///
  /// In en, this message translates to:
  /// **'Copy'**
  String get copy;

  /// No description provided for @copiedText.
  ///
  /// In en, this message translates to:
  /// **'Copied'**
  String get copiedText;

  /// No description provided for @bonus.
  ///
  /// In en, this message translates to:
  /// **'bonus'**
  String get bonus;

  /// No description provided for @order.
  ///
  /// In en, this message translates to:
  /// **'Order'**
  String get order;

  /// No description provided for @myOrders.
  ///
  /// In en, this message translates to:
  /// **'My orders'**
  String get myOrders;

  /// No description provided for @makeOrder.
  ///
  /// In en, this message translates to:
  /// **'Make order'**
  String get makeOrder;

  /// No description provided for @orderHow.
  ///
  /// In en, this message translates to:
  /// **'The price is held for 72 hours. You send the money, then type its transaction number here. Coins are added after our team has checked the payment.'**
  String get orderHow;

  /// No description provided for @rechargeClosed.
  ///
  /// In en, this message translates to:
  /// **'Buying coins is not open yet.'**
  String get rechargeClosed;

  /// No description provided for @stToPay.
  ///
  /// In en, this message translates to:
  /// **'Waiting for your payment'**
  String get stToPay;

  /// No description provided for @stCoinsAdded.
  ///
  /// In en, this message translates to:
  /// **'Coins added'**
  String get stCoinsAdded;

  /// No description provided for @stRefunded.
  ///
  /// In en, this message translates to:
  /// **'Refunded'**
  String get stRefunded;

  /// No description provided for @stExpired.
  ///
  /// In en, this message translates to:
  /// **'Expired'**
  String get stExpired;

  /// No description provided for @stSending.
  ///
  /// In en, this message translates to:
  /// **'Being sent'**
  String get stSending;

  /// No description provided for @payBefore.
  ///
  /// In en, this message translates to:
  /// **'Pay before'**
  String get payBefore;

  /// No description provided for @payWith.
  ///
  /// In en, this message translates to:
  /// **'Paid with'**
  String get payWith;

  /// No description provided for @payStep.
  ///
  /// In en, this message translates to:
  /// **'1. Send the money'**
  String get payStep;

  /// No description provided for @paidStep.
  ///
  /// In en, this message translates to:
  /// **'2. Tell us about it'**
  String get paidStep;

  /// No description provided for @payAsk.
  ///
  /// In en, this message translates to:
  /// **'Payment details are missing. Please ask support before you send money.'**
  String get payAsk;

  /// No description provided for @transactionNumber.
  ///
  /// In en, this message translates to:
  /// **'Transaction number'**
  String get transactionNumber;

  /// No description provided for @addReceipt.
  ///
  /// In en, this message translates to:
  /// **'Add receipt picture'**
  String get addReceipt;

  /// No description provided for @paySafety.
  ///
  /// In en, this message translates to:
  /// **'Send the exact amount. Never share a PIN or sign-in code with anyone.'**
  String get paySafety;

  /// No description provided for @iHavePaid.
  ///
  /// In en, this message translates to:
  /// **'I have paid'**
  String get iHavePaid;

  /// No description provided for @paymentSent.
  ///
  /// In en, this message translates to:
  /// **'Sent. We will check your payment.'**
  String get paymentSent;

  /// No description provided for @referenceShort.
  ///
  /// In en, this message translates to:
  /// **'Type the transaction number from your receipt.'**
  String get referenceShort;

  /// No description provided for @reviewNote.
  ///
  /// In en, this message translates to:
  /// **'Our team is checking your payment. We will tell you when the coins arrive.'**
  String get reviewNote;

  /// No description provided for @orderExpired.
  ///
  /// In en, this message translates to:
  /// **'This order has expired. Please make a new one. If you already paid, ask support for help.'**
  String get orderExpired;

  /// No description provided for @payoutsClosed.
  ///
  /// In en, this message translates to:
  /// **'Withdrawals are not open yet. Your diamonds stay safe in your wallet.'**
  String get payoutsClosed;

  /// No description provided for @amountUsd.
  ///
  /// In en, this message translates to:
  /// **'Amount in US dollars'**
  String get amountUsd;

  /// No description provided for @amountWrong.
  ///
  /// In en, this message translates to:
  /// **'Type an amount such as 10 or 12.50.'**
  String get amountWrong;

  /// No description provided for @mobileWrong.
  ///
  /// In en, this message translates to:
  /// **'Type the account number like 03001234567.'**
  String get mobileWrong;

  /// No description provided for @ibanWrong.
  ///
  /// In en, this message translates to:
  /// **'Type the full IBAN. It starts with PK and has 24 characters.'**
  String get ibanWrong;

  /// No description provided for @nameWrong.
  ///
  /// In en, this message translates to:
  /// **'Type the name on the account.'**
  String get nameWrong;

  /// No description provided for @chooseSeller.
  ///
  /// In en, this message translates to:
  /// **'Choose a seller.'**
  String get chooseSeller;

  /// No description provided for @sellerPayoutNote.
  ///
  /// In en, this message translates to:
  /// **'The seller sends you the money. Then you confirm here that it arrived.'**
  String get sellerPayoutNote;

  /// No description provided for @contact.
  ///
  /// In en, this message translates to:
  /// **'Contact'**
  String get contact;

  /// No description provided for @sentAmount.
  ///
  /// In en, this message translates to:
  /// **'Amount sent'**
  String get sentAmount;

  /// No description provided for @confirmReceiptNote.
  ///
  /// In en, this message translates to:
  /// **'Confirm only after you see the money in your account. This cannot be undone.'**
  String get confirmReceiptNote;

  /// No description provided for @moneyArrived.
  ///
  /// In en, this message translates to:
  /// **'I received the money'**
  String get moneyArrived;

  /// No description provided for @cancelPayout.
  ///
  /// In en, this message translates to:
  /// **'Cancel withdrawal'**
  String get cancelPayout;

  /// No description provided for @complain.
  ///
  /// In en, this message translates to:
  /// **'Complain'**
  String get complain;

  /// No description provided for @sellerSafety.
  ///
  /// In en, this message translates to:
  /// **'Contact a seller and give them your ID. Pay only sellers on this list, and never share a PIN or sign-in code.'**
  String get sellerSafety;

  /// No description provided for @sellerPurchases.
  ///
  /// In en, this message translates to:
  /// **'Bought from sellers'**
  String get sellerPurchases;

  /// No description provided for @myComplaints.
  ///
  /// In en, this message translates to:
  /// **'My complaints'**
  String get myComplaints;

  /// No description provided for @errorReferenceUsed.
  ///
  /// In en, this message translates to:
  /// **'This transaction number was already used.'**
  String get errorReferenceUsed;

  /// No description provided for @errorManyOrders.
  ///
  /// In en, this message translates to:
  /// **'You have five open orders. Finish those first.'**
  String get errorManyOrders;

  /// No description provided for @errorPictureUsed.
  ///
  /// In en, this message translates to:
  /// **'This picture is already attached to another payment.'**
  String get errorPictureUsed;

  /// No description provided for @errorComplaintOpen.
  ///
  /// In en, this message translates to:
  /// **'A complaint about this is already open.'**
  String get errorComplaintOpen;

  /// No description provided for @errorTooLate.
  ///
  /// In en, this message translates to:
  /// **'This can no longer be changed.'**
  String get errorTooLate;

  /// No description provided for @officialTime.
  ///
  /// In en, this message translates to:
  /// **'Usually within {n} hours'**
  String officialTime(int n);

  /// No description provided for @errorYourself.
  ///
  /// In en, this message translates to:
  /// **'You cannot do this with your own account.'**
  String get errorYourself;

  /// No description provided for @errorContact.
  ///
  /// In en, this message translates to:
  /// **'You cannot contact this person.'**
  String get errorContact;

  /// No description provided for @chatWait.
  ///
  /// In en, this message translates to:
  /// **'Please wait until this person answers.'**
  String get chatWait;

  /// No description provided for @errorPicturesLater.
  ///
  /// In en, this message translates to:
  /// **'You can send pictures after this person answers or becomes your friend.'**
  String get errorPicturesLater;

  /// No description provided for @errorMessaging.
  ///
  /// In en, this message translates to:
  /// **'Your account may not send messages right now.'**
  String get errorMessaging;

  /// No description provided for @errorFamilyName.
  ///
  /// In en, this message translates to:
  /// **'Another family already has this name.'**
  String get errorFamilyName;

  /// No description provided for @errorInFamily.
  ///
  /// In en, this message translates to:
  /// **'You are already in a family.'**
  String get errorInFamily;

  /// No description provided for @errorFamilyFull.
  ///
  /// In en, this message translates to:
  /// **'This family is full.'**
  String get errorFamilyFull;

  /// No description provided for @errorFamilyInvite.
  ///
  /// In en, this message translates to:
  /// **'Only invited people can join this family.'**
  String get errorFamilyInvite;

  /// No description provided for @errorFamilyRefused.
  ///
  /// In en, this message translates to:
  /// **'You cannot join this family.'**
  String get errorFamilyRefused;

  /// No description provided for @familySuspended.
  ///
  /// In en, this message translates to:
  /// **'Mehfil Live has suspended this family. Chat and changes are closed.'**
  String get familySuspended;

  /// No description provided for @errorRequestGone.
  ///
  /// In en, this message translates to:
  /// **'This request is no longer open.'**
  String get errorRequestGone;

  /// No description provided for @errorHandOver.
  ///
  /// In en, this message translates to:
  /// **'Make somebody else the leader first, or close the family.'**
  String get errorHandOver;

  /// No description provided for @errorNotInFamily.
  ///
  /// In en, this message translates to:
  /// **'You are not in this family.'**
  String get errorNotInFamily;

  /// No description provided for @errorEldersOnly.
  ///
  /// In en, this message translates to:
  /// **'Only the leader and admins can do this.'**
  String get errorEldersOnly;

  /// No description provided for @errorOwnerOnly.
  ///
  /// In en, this message translates to:
  /// **'Only the family leader can do this.'**
  String get errorOwnerOnly;

  /// No description provided for @errorNotOnPerson.
  ///
  /// In en, this message translates to:
  /// **'You cannot do this to this person.'**
  String get errorNotOnPerson;

  /// No description provided for @seen.
  ///
  /// In en, this message translates to:
  /// **'Read'**
  String get seen;

  /// No description provided for @chatLeft.
  ///
  /// In en, this message translates to:
  /// **'Until this person answers you can send {n} more messages, without pictures.'**
  String chatLeft(int n);

  /// No description provided for @chatGone.
  ///
  /// In en, this message translates to:
  /// **'This account was deleted.'**
  String get chatGone;

  /// No description provided for @sendPicture.
  ///
  /// In en, this message translates to:
  /// **'Send a picture'**
  String get sendPicture;

  /// No description provided for @deleteForAll.
  ///
  /// In en, this message translates to:
  /// **'Delete for everyone'**
  String get deleteForAll;

  /// No description provided for @noPerson.
  ///
  /// In en, this message translates to:
  /// **'Nobody has this ID or username.'**
  String get noPerson;

  /// No description provided for @unfriend.
  ///
  /// In en, this message translates to:
  /// **'Remove friend'**
  String get unfriend;

  /// No description provided for @unfriendTitle.
  ///
  /// In en, this message translates to:
  /// **'Remove {name} from your friends?'**
  String unfriendTitle(String name);

  /// No description provided for @friendsNow.
  ///
  /// In en, this message translates to:
  /// **'You are friends'**
  String get friendsNow;

  /// No description provided for @wantsFriend.
  ///
  /// In en, this message translates to:
  /// **'{name} wants to be your friend'**
  String wantsFriend(String name);

  /// No description provided for @cancelRequest.
  ///
  /// In en, this message translates to:
  /// **'Cancel request'**
  String get cancelRequest;

  /// No description provided for @sentRequests.
  ///
  /// In en, this message translates to:
  /// **'Requests I sent'**
  String get sentRequests;

  /// No description provided for @noFollowers.
  ///
  /// In en, this message translates to:
  /// **'Nobody follows you yet.'**
  String get noFollowers;

  /// No description provided for @familyChat.
  ///
  /// In en, this message translates to:
  /// **'Family chat'**
  String get familyChat;

  /// No description provided for @searchFamilies.
  ///
  /// In en, this message translates to:
  /// **'Family name, tag or ID'**
  String get searchFamilies;

  /// No description provided for @familyTagHint.
  ///
  /// In en, this message translates to:
  /// **'Tag, 2 to 5 English letters or digits'**
  String get familyTagHint;

  /// No description provided for @familyNameShort.
  ///
  /// In en, this message translates to:
  /// **'Use at least 3 letters.'**
  String get familyNameShort;

  /// No description provided for @familyNotice.
  ///
  /// In en, this message translates to:
  /// **'Notice for the family'**
  String get familyNotice;

  /// No description provided for @joinOpen.
  ///
  /// In en, this message translates to:
  /// **'Anyone may join'**
  String get joinOpen;

  /// No description provided for @joinRequest.
  ///
  /// In en, this message translates to:
  /// **'After approval'**
  String get joinRequest;

  /// No description provided for @joinNow.
  ///
  /// In en, this message translates to:
  /// **'Join this family'**
  String get joinNow;

  /// No description provided for @familyInvited.
  ///
  /// In en, this message translates to:
  /// **'{name} invited you'**
  String familyInvited(String name);

  /// No description provided for @familyAsked.
  ///
  /// In en, this message translates to:
  /// **'You asked to join. Waiting for an answer.'**
  String get familyAsked;

  /// No description provided for @invitedWaiting.
  ///
  /// In en, this message translates to:
  /// **'Invited, no answer yet'**
  String get invitedWaiting;

  /// No description provided for @member.
  ///
  /// In en, this message translates to:
  /// **'Member'**
  String get member;

  /// No description provided for @membersOf.
  ///
  /// In en, this message translates to:
  /// **'{n} of {max} members'**
  String membersOf(int n, int max);

  /// No description provided for @editFamily.
  ///
  /// In en, this message translates to:
  /// **'Edit family'**
  String get editFamily;

  /// No description provided for @leaveFamily.
  ///
  /// In en, this message translates to:
  /// **'Leave family'**
  String get leaveFamily;

  /// No description provided for @closeFamily.
  ///
  /// In en, this message translates to:
  /// **'Close family'**
  String get closeFamily;

  /// No description provided for @closeFamilyTitle.
  ///
  /// In en, this message translates to:
  /// **'Close this family for good?'**
  String get closeFamilyTitle;

  /// No description provided for @closeFamilyBody.
  ///
  /// In en, this message translates to:
  /// **'Every member leaves and the family chat ends. This cannot be undone.'**
  String get closeFamilyBody;

  /// No description provided for @makeOwner.
  ///
  /// In en, this message translates to:
  /// **'Make leader'**
  String get makeOwner;

  /// No description provided for @makeOwnerTitle.
  ///
  /// In en, this message translates to:
  /// **'Make {name} the leader?'**
  String makeOwnerTitle(String name);

  /// No description provided for @makeOwnerBody.
  ///
  /// In en, this message translates to:
  /// **'You become an admin. Only the new leader can give it back.'**
  String get makeOwnerBody;

  /// No description provided for @elderCan.
  ///
  /// In en, this message translates to:
  /// **'Admins accept and invite people, remove members, delete messages, write the notice and look after the family room.'**
  String get elderCan;

  /// No description provided for @removeMemberTitle.
  ///
  /// In en, this message translates to:
  /// **'Remove {name} from the family?'**
  String removeMemberTitle(String name);

  /// No description provided for @familyRanking.
  ///
  /// In en, this message translates to:
  /// **'Family ranking'**
  String get familyRanking;

  /// No description provided for @lastWeek.
  ///
  /// In en, this message translates to:
  /// **'Last week'**
  String get lastWeek;

  /// No description provided for @thisMonth.
  ///
  /// In en, this message translates to:
  /// **'This month'**
  String get thisMonth;

  /// No description provided for @noFamilyRanked.
  ///
  /// In en, this message translates to:
  /// **'No family is ranked for this time yet.'**
  String get noFamilyRanked;

  /// No description provided for @rankNote.
  ///
  /// In en, this message translates to:
  /// **'Ranked by the coins members spent on gifts while in the family. A new week starts on Monday, Pakistan time.'**
  String get rankNote;

  /// No description provided for @myFamilyRank.
  ///
  /// In en, this message translates to:
  /// **'Your family is number {n}'**
  String myFamilyRank(int n);

  /// No description provided for @myFamilyNoRank.
  ///
  /// In en, this message translates to:
  /// **'Your family is not ranked for this time yet.'**
  String get myFamilyNoRank;

  /// No description provided for @rankThisWeek.
  ///
  /// In en, this message translates to:
  /// **'Number {n} this week'**
  String rankThisWeek(int n);

  /// No description provided for @noRankYet.
  ///
  /// In en, this message translates to:
  /// **'Not ranked this week yet'**
  String get noRankYet;

  /// No description provided for @topReceivers.
  ///
  /// In en, this message translates to:
  /// **'Top Charm'**
  String get topReceivers;

  /// No description provided for @agencies.
  ///
  /// In en, this message translates to:
  /// **'Agencies'**
  String get agencies;

  /// No description provided for @noteGivers.
  ///
  /// In en, this message translates to:
  /// **'Ranked by the coins spent on gifts. A new week starts on Monday, Pakistan time.'**
  String get noteGivers;

  /// No description provided for @noteReceivers.
  ///
  /// In en, this message translates to:
  /// **'Ranked by the coins of the gifts received. A new week starts on Monday, Pakistan time.'**
  String get noteReceivers;

  /// No description provided for @noteRooms.
  ///
  /// In en, this message translates to:
  /// **'Ranked by the coins of the gifts sent in the room. A new week starts on Monday, Pakistan time.'**
  String get noteRooms;

  /// No description provided for @noteHosts.
  ///
  /// In en, this message translates to:
  /// **'Ranked by the coins of the gifts hosts received. A new week starts on Monday, Pakistan time.'**
  String get noteHosts;

  /// No description provided for @noteFamilies.
  ///
  /// In en, this message translates to:
  /// **'Ranked by the coins members spent on gifts while in the family. A new week starts on Monday, Pakistan time.'**
  String get noteFamilies;

  /// No description provided for @noteAgencies.
  ///
  /// In en, this message translates to:
  /// **'Ranked by the coins of the gifts hosts received while in the agency. A new week starts on Monday, Pakistan time.'**
  String get noteAgencies;

  /// No description provided for @placeMe.
  ///
  /// In en, this message translates to:
  /// **'You are number {n}'**
  String placeMe(int n);

  /// No description provided for @placeRoom.
  ///
  /// In en, this message translates to:
  /// **'Your room is number {n}'**
  String placeRoom(int n);

  /// No description provided for @placeAgency.
  ///
  /// In en, this message translates to:
  /// **'Your agency is number {n}'**
  String placeAgency(int n);

  /// No description provided for @placeNone.
  ///
  /// In en, this message translates to:
  /// **'No place yet'**
  String get placeNone;

  /// No description provided for @noEventsNow.
  ///
  /// In en, this message translates to:
  /// **'No events at the moment.'**
  String get noEventsNow;

  /// No description provided for @eventsNow.
  ///
  /// In en, this message translates to:
  /// **'Now'**
  String get eventsNow;

  /// No description provided for @eventsSoon.
  ///
  /// In en, this message translates to:
  /// **'Coming soon'**
  String get eventsSoon;

  /// No description provided for @eventsPast.
  ///
  /// In en, this message translates to:
  /// **'Finished'**
  String get eventsPast;

  /// No description provided for @eventOne.
  ///
  /// In en, this message translates to:
  /// **'Event'**
  String get eventOne;

  /// No description provided for @eventStarts.
  ///
  /// In en, this message translates to:
  /// **'Starts {time}'**
  String eventStarts(String time);

  /// No description provided for @eventEnds.
  ///
  /// In en, this message translates to:
  /// **'Ends {time}'**
  String eventEnds(String time);

  /// No description provided for @eventEnded.
  ///
  /// In en, this message translates to:
  /// **'Ended {time}'**
  String eventEnded(String time);

  /// No description provided for @eventCounting.
  ///
  /// In en, this message translates to:
  /// **'Ended. The results are being counted.'**
  String get eventCounting;

  /// No description provided for @eventRules.
  ///
  /// In en, this message translates to:
  /// **'Rules'**
  String get eventRules;

  /// No description provided for @eventRewards.
  ///
  /// In en, this message translates to:
  /// **'Rewards'**
  String get eventRewards;

  /// No description provided for @eventPlaces.
  ///
  /// In en, this message translates to:
  /// **'Places now'**
  String get eventPlaces;

  /// No description provided for @eventResults.
  ///
  /// In en, this message translates to:
  /// **'Results'**
  String get eventResults;

  /// No description provided for @ruleGivers.
  ///
  /// In en, this message translates to:
  /// **'Send gifts. Every coin you spend on them counts.'**
  String get ruleGivers;

  /// No description provided for @ruleReceivers.
  ///
  /// In en, this message translates to:
  /// **'Receive gifts. Their coins count for you.'**
  String get ruleReceivers;

  /// No description provided for @ruleRooms.
  ///
  /// In en, this message translates to:
  /// **'Gifts sent inside a room count for that room.'**
  String get ruleRooms;

  /// No description provided for @ruleHosts.
  ///
  /// In en, this message translates to:
  /// **'For approved hosts. The coins of the gifts they receive count.'**
  String get ruleHosts;

  /// No description provided for @ruleFamilies.
  ///
  /// In en, this message translates to:
  /// **'Gifts sent by members count for their family.'**
  String get ruleFamilies;

  /// No description provided for @ruleAgencies.
  ///
  /// In en, this message translates to:
  /// **'Gifts received by an agency\'s hosts count for the agency.'**
  String get ruleAgencies;

  /// No description provided for @eventGifts.
  ///
  /// In en, this message translates to:
  /// **'Only these gifts count: {names}'**
  String eventGifts(String names);

  /// No description provided for @eventAccountAge.
  ///
  /// In en, this message translates to:
  /// **'{n,plural, =1{The account must be at least 1 day old at the start.} other{The account must be at least {n} days old at the start.}}'**
  String eventAccountAge(int n);

  /// No description provided for @eventLeast.
  ///
  /// In en, this message translates to:
  /// **'A reward needs at least {coins} coins of gifts.'**
  String eventLeast(String coins);

  /// No description provided for @eventTie.
  ///
  /// In en, this message translates to:
  /// **'With equal coins, whoever got there first is ahead.'**
  String get eventTie;

  /// No description provided for @eventOwner.
  ///
  /// In en, this message translates to:
  /// **'The owner receives the reward.'**
  String get eventOwner;

  /// No description provided for @eventPlace.
  ///
  /// In en, this message translates to:
  /// **'Place {n}'**
  String eventPlace(int n);

  /// No description provided for @eventPlaceRange.
  ///
  /// In en, this message translates to:
  /// **'Places {from} to {to}'**
  String eventPlaceRange(int from, int to);

  /// No description provided for @itemFrame.
  ///
  /// In en, this message translates to:
  /// **'Frame'**
  String get itemFrame;

  /// No description provided for @itemEntrance.
  ///
  /// In en, this message translates to:
  /// **'Entrance'**
  String get itemEntrance;

  /// No description provided for @itemBadge.
  ///
  /// In en, this message translates to:
  /// **'Badge'**
  String get itemBadge;

  /// No description provided for @itemForever.
  ///
  /// In en, this message translates to:
  /// **'Permanent'**
  String get itemForever;

  /// No description provided for @itemDays.
  ///
  /// In en, this message translates to:
  /// **'{n,plural, =1{1 day} other{{n} days}}'**
  String itemDays(int n);

  /// No description provided for @trivia.
  ///
  /// In en, this message translates to:
  /// **'Trivia'**
  String get trivia;

  /// No description provided for @wordGame.
  ///
  /// In en, this message translates to:
  /// **'Word game'**
  String get wordGame;

  /// No description provided for @miniGames.
  ///
  /// In en, this message translates to:
  /// **'Mini games'**
  String get miniGames;

  /// No description provided for @modeClassic.
  ///
  /// In en, this message translates to:
  /// **'Classic'**
  String get modeClassic;

  /// No description provided for @modeQuick.
  ///
  /// In en, this message translates to:
  /// **'Quick'**
  String get modeQuick;

  /// No description provided for @modeMixed.
  ///
  /// In en, this message translates to:
  /// **'Mixed'**
  String get modeMixed;

  /// No description provided for @modeEasy.
  ///
  /// In en, this message translates to:
  /// **'Easy'**
  String get modeEasy;

  /// No description provided for @modeHard.
  ///
  /// In en, this message translates to:
  /// **'Hard'**
  String get modeHard;

  /// No description provided for @howLudo.
  ///
  /// In en, this message translates to:
  /// **'Bring your tokens home first. A six brings a token out, and landing on one token sends it back.'**
  String get howLudo;

  /// No description provided for @howLudoClassic.
  ///
  /// In en, this message translates to:
  /// **'Four tokens each.'**
  String get howLudoClassic;

  /// No description provided for @howLudoQuick.
  ///
  /// In en, this message translates to:
  /// **'Two tokens each, and one is already on the way.'**
  String get howLudoQuick;

  /// No description provided for @howTrivia.
  ///
  /// In en, this message translates to:
  /// **'Choose the right answer. Whoever is faster gets more.'**
  String get howTrivia;

  /// No description provided for @howWord.
  ///
  /// In en, this message translates to:
  /// **'Put the letters in order. The hint tells you what the word means.'**
  String get howWord;

  /// No description provided for @howCards.
  ///
  /// In en, this message translates to:
  /// **'Lay a card with the same colour or sign. Whoever has no cards left wins.'**
  String get howCards;

  /// No description provided for @howDomino.
  ///
  /// In en, this message translates to:
  /// **'Lay a tile that fits one of the ends. Whoever has no tiles left wins.'**
  String get howDomino;

  /// No description provided for @howTruth.
  ///
  /// In en, this message translates to:
  /// **'Answer a question or do a small task. Nobody wins, everybody laughs.'**
  String get howTruth;

  /// No description provided for @gamesFree.
  ///
  /// In en, this message translates to:
  /// **'In games you win points for the ranking, not coins.'**
  String get gamesFree;

  /// No description provided for @gamesClosed.
  ///
  /// In en, this message translates to:
  /// **'The games are closed at the moment.'**
  String get gamesClosed;

  /// No description provided for @playersRange.
  ///
  /// In en, this message translates to:
  /// **'{min} to {max} players'**
  String playersRange(int min, int max);

  /// No description provided for @backToTable.
  ///
  /// In en, this message translates to:
  /// **'Back to your table: {game}'**
  String backToTable(String game);

  /// No description provided for @playNow.
  ///
  /// In en, this message translates to:
  /// **'Play now'**
  String get playNow;

  /// No description provided for @playNowHint.
  ///
  /// In en, this message translates to:
  /// **'Finds other players and starts by itself.'**
  String get playNowHint;

  /// No description provided for @openTable.
  ///
  /// In en, this message translates to:
  /// **'Open a table'**
  String get openTable;

  /// No description provided for @pointsFor.
  ///
  /// In en, this message translates to:
  /// **'{first} points for the first place, {second} for the second.'**
  String pointsFor(String first, String second);

  /// No description provided for @playerRanking.
  ///
  /// In en, this message translates to:
  /// **'Player ranking'**
  String get playerRanking;

  /// No description provided for @myGames.
  ///
  /// In en, this message translates to:
  /// **'My games'**
  String get myGames;

  /// No description provided for @noGamesYet.
  ///
  /// In en, this message translates to:
  /// **'You have not played a game yet.'**
  String get noGamesYet;

  /// No description provided for @scoreIs.
  ///
  /// In en, this message translates to:
  /// **'Score: {n}'**
  String scoreIs(int n);

  /// No description provided for @voided.
  ///
  /// In en, this message translates to:
  /// **'Voided'**
  String get voided;

  /// No description provided for @voidedNote.
  ///
  /// In en, this message translates to:
  /// **'Our team voided this result. It does not count.'**
  String get voidedNote;

  /// No description provided for @leaveTableTitle.
  ///
  /// In en, this message translates to:
  /// **'Leave the game?'**
  String get leaveTableTitle;

  /// No description provided for @leaveTableBody.
  ///
  /// In en, this message translates to:
  /// **'The others play on. You get no points for this game.'**
  String get leaveTableBody;

  /// No description provided for @openProfile.
  ///
  /// In en, this message translates to:
  /// **'Open profile'**
  String get openProfile;

  /// No description provided for @tableClosed.
  ///
  /// In en, this message translates to:
  /// **'This table was closed.'**
  String get tableClosed;

  /// No description provided for @notPlaying.
  ///
  /// In en, this message translates to:
  /// **'You are no longer in this game.'**
  String get notPlaying;

  /// No description provided for @secondsShort.
  ///
  /// In en, this message translates to:
  /// **'{n}s'**
  String secondsShort(int n);

  /// No description provided for @startsSoon.
  ///
  /// In en, this message translates to:
  /// **'The game starts by itself soon.'**
  String get startsSoon;

  /// No description provided for @hostStarts.
  ///
  /// In en, this message translates to:
  /// **'The player who opened the table starts the game.'**
  String get hostStarts;

  /// No description provided for @searching.
  ///
  /// In en, this message translates to:
  /// **'Looking for another player…'**
  String get searching;

  /// No description provided for @practice.
  ///
  /// In en, this message translates to:
  /// **'Alone it is only practice, without points.'**
  String get practice;

  /// No description provided for @inviteFriends.
  ///
  /// In en, this message translates to:
  /// **'Invite friends'**
  String get inviteFriends;

  /// No description provided for @inviteOne.
  ///
  /// In en, this message translates to:
  /// **'Invite'**
  String get inviteOne;

  /// No description provided for @gameTie.
  ///
  /// In en, this message translates to:
  /// **'It is a tie'**
  String get gameTie;

  /// No description provided for @youWin.
  ///
  /// In en, this message translates to:
  /// **'You win!'**
  String get youWin;

  /// No description provided for @leftGame.
  ///
  /// In en, this message translates to:
  /// **'Left the game'**
  String get leftGame;

  /// No description provided for @pointsNote.
  ///
  /// In en, this message translates to:
  /// **'Points count in the player ranking. They are not coins.'**
  String get pointsNote;

  /// No description provided for @playAgain.
  ///
  /// In en, this message translates to:
  /// **'Play again'**
  String get playAgain;

  /// No description provided for @questionOf.
  ///
  /// In en, this message translates to:
  /// **'Question {n} of {total}'**
  String questionOf(int n, int total);

  /// No description provided for @answerRight.
  ///
  /// In en, this message translates to:
  /// **'Right! +{n}'**
  String answerRight(int n);

  /// No description provided for @answerWrong.
  ///
  /// In en, this message translates to:
  /// **'Not this time'**
  String get answerWrong;

  /// No description provided for @noAnswerGiven.
  ///
  /// In en, this message translates to:
  /// **'Time is up'**
  String get noAnswerGiven;

  /// No description provided for @waitOthers.
  ///
  /// In en, this message translates to:
  /// **'Waiting for the others…'**
  String get waitOthers;

  /// No description provided for @takeBackLetter.
  ///
  /// In en, this message translates to:
  /// **'Take the last letter back'**
  String get takeBackLetter;

  /// No description provided for @wordHint.
  ///
  /// In en, this message translates to:
  /// **'Tap the letters in order. Tap the word to take a letter back.'**
  String get wordHint;

  /// No description provided for @wordWrong.
  ///
  /// In en, this message translates to:
  /// **'Not this word. Tries left: {n}'**
  String wordWrong(int n);

  /// No description provided for @gameOpened.
  ///
  /// In en, this message translates to:
  /// **'{name} opened a table: {game}'**
  String gameOpened(String name, String game);

  /// No description provided for @blindBox.
  ///
  /// In en, this message translates to:
  /// **'Lucky Blind Box'**
  String get blindBox;

  /// No description provided for @boxDaily.
  ///
  /// In en, this message translates to:
  /// **'One free box every day.'**
  String get boxDaily;

  /// No description provided for @boxOpen.
  ///
  /// In en, this message translates to:
  /// **'Open the box'**
  String get boxOpen;

  /// No description provided for @boxToday.
  ///
  /// In en, this message translates to:
  /// **'Today you got'**
  String get boxToday;

  /// No description provided for @boxAlready.
  ///
  /// In en, this message translates to:
  /// **'You already have this one, so nothing was added.'**
  String get boxAlready;

  /// No description provided for @boxBag.
  ///
  /// In en, this message translates to:
  /// **'See my bag'**
  String get boxBag;

  /// No description provided for @boxNext.
  ///
  /// In en, this message translates to:
  /// **'Next box: {time}'**
  String boxNext(String time);

  /// No description provided for @boxChances.
  ///
  /// In en, this message translates to:
  /// **'What can be inside, and how likely'**
  String get boxChances;

  /// No description provided for @boxFair.
  ///
  /// In en, this message translates to:
  /// **'The box is free and cannot be bought. The server draws the result with exactly these chances.'**
  String get boxFair;

  /// No description provided for @boxClosed.
  ///
  /// In en, this message translates to:
  /// **'The Lucky Blind Box is closed at the moment.'**
  String get boxClosed;

  /// No description provided for @topPlayers.
  ///
  /// In en, this message translates to:
  /// **'Game players'**
  String get topPlayers;

  /// No description provided for @notePlayers.
  ///
  /// In en, this message translates to:
  /// **'Ranked by the points from games. A new week starts on Monday, Pakistan time.'**
  String get notePlayers;

  /// No description provided for @rulePlayers.
  ///
  /// In en, this message translates to:
  /// **'Play games against others. The points for your place count.'**
  String get rulePlayers;

  /// No description provided for @eventGames.
  ///
  /// In en, this message translates to:
  /// **'Only these games count: {names}'**
  String eventGames(String names);

  /// No description provided for @eventLeastPoints.
  ///
  /// In en, this message translates to:
  /// **'A reward needs at least {points} points.'**
  String eventLeastPoints(String points);

  /// No description provided for @eventTiePoints.
  ///
  /// In en, this message translates to:
  /// **'With equal points, whoever got there first is ahead.'**
  String get eventTiePoints;

  /// No description provided for @repCheating.
  ///
  /// In en, this message translates to:
  /// **'Cheating'**
  String get repCheating;

  /// No description provided for @errorGameClosed.
  ///
  /// In en, this message translates to:
  /// **'This game is closed at the moment.'**
  String get errorGameClosed;

  /// No description provided for @errorAtTable.
  ///
  /// In en, this message translates to:
  /// **'You are already at a table. Leave it first.'**
  String get errorAtTable;

  /// No description provided for @errorGameStarted.
  ///
  /// In en, this message translates to:
  /// **'This game has already started.'**
  String get errorGameStarted;

  /// No description provided for @errorTableFull.
  ///
  /// In en, this message translates to:
  /// **'This table is full.'**
  String get errorTableFull;

  /// No description provided for @errorFewPlayers.
  ///
  /// In en, this message translates to:
  /// **'Another player is needed.'**
  String get errorFewPlayers;

  /// No description provided for @errorFewQuestions.
  ///
  /// In en, this message translates to:
  /// **'There are not enough questions for this choice yet.'**
  String get errorFewQuestions;

  /// No description provided for @errorNotTableHost.
  ///
  /// In en, this message translates to:
  /// **'Only the player who opened the table can start.'**
  String get errorNotTableHost;

  /// No description provided for @errorMove.
  ///
  /// In en, this message translates to:
  /// **'That move is not possible now.'**
  String get errorMove;

  /// No description provided for @errorFriendsOnly.
  ///
  /// In en, this message translates to:
  /// **'You can invite only your friends.'**
  String get errorFriendsOnly;

  /// No description provided for @dawat.
  ///
  /// In en, this message translates to:
  /// **'Greedy Dawat'**
  String get dawat;

  /// No description provided for @dawatPro.
  ///
  /// In en, this message translates to:
  /// **'Greedy Dawat Pro'**
  String get dawatPro;

  /// No description provided for @dawatLine.
  ///
  /// In en, this message translates to:
  /// **'Greedy Dawat Line'**
  String get dawatLine;

  /// No description provided for @howTeenPatti.
  ///
  /// In en, this message translates to:
  /// **'Three cards each. Play blind or look, stay in or pack. The best hand takes the pot of play points.'**
  String get howTeenPatti;

  /// No description provided for @howDawat.
  ///
  /// In en, this message translates to:
  /// **'Which dish will the wheel stop at?'**
  String get howDawat;

  /// No description provided for @howLine.
  ///
  /// In en, this message translates to:
  /// **'Three of the same on a line win.'**
  String get howLine;

  /// No description provided for @chanceGames.
  ///
  /// In en, this message translates to:
  /// **'Games of chance'**
  String get chanceGames;

  /// No description provided for @playPoints.
  ///
  /// In en, this message translates to:
  /// **'Play points'**
  String get playPoints;

  /// No description provided for @playPointsNote.
  ///
  /// In en, this message translates to:
  /// **'Play points are free. They cannot be bought, sent, exchanged for coins or withdrawn.'**
  String get playPointsNote;

  /// No description provided for @takeDaily.
  ///
  /// In en, this message translates to:
  /// **'Take today’s {n}'**
  String takeDaily(String n);

  /// No description provided for @bringsPoints.
  ///
  /// In en, this message translates to:
  /// **'Everybody brings {n} play points to the table.'**
  String bringsPoints(String n);

  /// No description provided for @boxChances0.
  ///
  /// In en, this message translates to:
  /// **'Chances and pay'**
  String get boxChances0;

  /// No description provided for @chanceFair.
  ///
  /// In en, this message translates to:
  /// **'The server draws every result with exactly these chances, after everybody has chosen. Nobody can change it.'**
  String get chanceFair;

  /// No description provided for @chooseNow.
  ///
  /// In en, this message translates to:
  /// **'Choose now'**
  String get chooseNow;

  /// No description provided for @resultNow.
  ///
  /// In en, this message translates to:
  /// **'Result'**
  String get resultNow;

  /// No description provided for @tapToPut.
  ///
  /// In en, this message translates to:
  /// **'Tap a place to put play points on it.'**
  String get tapToPut;

  /// No description provided for @youPut.
  ///
  /// In en, this message translates to:
  /// **'You put in {n}'**
  String youPut(String n);

  /// No description provided for @youWon.
  ///
  /// In en, this message translates to:
  /// **'You won {n} play points!'**
  String youWon(String n);

  /// No description provided for @notThisTime.
  ///
  /// In en, this message translates to:
  /// **'Not this time'**
  String get notThisTime;

  /// No description provided for @wonBy.
  ///
  /// In en, this message translates to:
  /// **'{what} wins'**
  String wonBy(String what);

  /// No description provided for @handLetter.
  ///
  /// In en, this message translates to:
  /// **'Hand {letter}'**
  String handLetter(String letter);

  /// No description provided for @handTrail.
  ///
  /// In en, this message translates to:
  /// **'Trail'**
  String get handTrail;

  /// No description provided for @handPure.
  ///
  /// In en, this message translates to:
  /// **'Pure sequence'**
  String get handPure;

  /// No description provided for @handSequence.
  ///
  /// In en, this message translates to:
  /// **'Sequence'**
  String get handSequence;

  /// No description provided for @handColor.
  ///
  /// In en, this message translates to:
  /// **'Colour'**
  String get handColor;

  /// No description provided for @handPair.
  ///
  /// In en, this message translates to:
  /// **'Pair'**
  String get handPair;

  /// No description provided for @handHigh.
  ///
  /// In en, this message translates to:
  /// **'High card'**
  String get handHigh;

  /// No description provided for @handOf.
  ///
  /// In en, this message translates to:
  /// **'Hand {n} of {total}'**
  String handOf(int n, int total);

  /// No description provided for @pot.
  ///
  /// In en, this message translates to:
  /// **'Pot'**
  String get pot;

  /// No description provided for @packed.
  ///
  /// In en, this message translates to:
  /// **'Packed'**
  String get packed;

  /// No description provided for @seenCards.
  ///
  /// In en, this message translates to:
  /// **'Seen'**
  String get seenCards;

  /// No description provided for @blind.
  ///
  /// In en, this message translates to:
  /// **'Blind'**
  String get blind;

  /// No description provided for @seeCards.
  ///
  /// In en, this message translates to:
  /// **'See cards'**
  String get seeCards;

  /// No description provided for @pack.
  ///
  /// In en, this message translates to:
  /// **'Pack'**
  String get pack;

  /// No description provided for @chaal.
  ///
  /// In en, this message translates to:
  /// **'Chaal'**
  String get chaal;

  /// No description provided for @raiseIt.
  ///
  /// In en, this message translates to:
  /// **'Raise'**
  String get raiseIt;

  /// No description provided for @showCards.
  ///
  /// In en, this message translates to:
  /// **'Show'**
  String get showCards;

  /// No description provided for @nextHandWait.
  ///
  /// In en, this message translates to:
  /// **'You are out of this hand. The next one starts soon.'**
  String get nextHandWait;

  /// No description provided for @wonHand.
  ///
  /// In en, this message translates to:
  /// **'{name} won {n}'**
  String wonHand(String name, String n);

  /// No description provided for @endedWith.
  ///
  /// In en, this message translates to:
  /// **'{n} play points'**
  String endedWith(String n);

  /// No description provided for @linesOf.
  ///
  /// In en, this message translates to:
  /// **'{n, plural, =1{1 line} other{{n} lines}}'**
  String linesOf(int n);

  /// No description provided for @lineHow.
  ///
  /// In en, this message translates to:
  /// **'Three of the same on a line win.'**
  String get lineHow;

  /// No description provided for @spinFor.
  ///
  /// In en, this message translates to:
  /// **'Spin for {n}'**
  String spinFor(String n);

  /// No description provided for @threeOf.
  ///
  /// In en, this message translates to:
  /// **'Three {dish}'**
  String threeOf(String dish);

  /// No description provided for @dishSamosa.
  ///
  /// In en, this message translates to:
  /// **'Samosa'**
  String get dishSamosa;

  /// No description provided for @dishKarahi.
  ///
  /// In en, this message translates to:
  /// **'Karahi'**
  String get dishKarahi;

  /// No description provided for @dishJalebi.
  ///
  /// In en, this message translates to:
  /// **'Jalebi'**
  String get dishJalebi;

  /// No description provided for @dishKebab.
  ///
  /// In en, this message translates to:
  /// **'Kebab'**
  String get dishKebab;

  /// No description provided for @dishChai.
  ///
  /// In en, this message translates to:
  /// **'Chai'**
  String get dishChai;

  /// No description provided for @dishBiryani.
  ///
  /// In en, this message translates to:
  /// **'Biryani'**
  String get dishBiryani;

  /// No description provided for @dishGulab.
  ///
  /// In en, this message translates to:
  /// **'Gulab jamun'**
  String get dishGulab;

  /// No description provided for @dishMango.
  ///
  /// In en, this message translates to:
  /// **'Mango'**
  String get dishMango;

  /// No description provided for @dishPakora.
  ///
  /// In en, this message translates to:
  /// **'Pakora'**
  String get dishPakora;

  /// No description provided for @dishBarfi.
  ///
  /// In en, this message translates to:
  /// **'Barfi'**
  String get dishBarfi;

  /// No description provided for @dishNaan.
  ///
  /// In en, this message translates to:
  /// **'Naan'**
  String get dishNaan;

  /// No description provided for @dishKheer.
  ///
  /// In en, this message translates to:
  /// **'Kheer'**
  String get dishKheer;

  /// No description provided for @dishSajji.
  ///
  /// In en, this message translates to:
  /// **'Sajji'**
  String get dishSajji;

  /// No description provided for @dishSweet.
  ///
  /// In en, this message translates to:
  /// **'Sweets'**
  String get dishSweet;

  /// No description provided for @dishSavoury.
  ///
  /// In en, this message translates to:
  /// **'Savoury'**
  String get dishSavoury;

  /// No description provided for @errorFewPoints.
  ///
  /// In en, this message translates to:
  /// **'You do not have enough play points.'**
  String get errorFewPoints;

  /// No description provided for @errorRoundOver.
  ///
  /// In en, this message translates to:
  /// **'This round is over. Choose in the next one.'**
  String get errorRoundOver;

  /// No description provided for @errorRoundLimit.
  ///
  /// In en, this message translates to:
  /// **'That is more than one person can use in a round.'**
  String get errorRoundLimit;

  /// No description provided for @teenPatti.
  ///
  /// In en, this message translates to:
  /// **'Teen Patti'**
  String get teenPatti;

  /// No description provided for @diceGame.
  ///
  /// In en, this message translates to:
  /// **'Dice'**
  String get diceGame;

  /// No description provided for @howWheel.
  ///
  /// In en, this message translates to:
  /// **'Which colour will the wheel stop at?'**
  String get howWheel;

  /// No description provided for @howDice.
  ///
  /// In en, this message translates to:
  /// **'Three dice: small, big, odd or even?'**
  String get howDice;

  /// No description provided for @colorRed.
  ///
  /// In en, this message translates to:
  /// **'Red'**
  String get colorRed;

  /// No description provided for @colorBlue.
  ///
  /// In en, this message translates to:
  /// **'Blue'**
  String get colorBlue;

  /// No description provided for @colorGreen.
  ///
  /// In en, this message translates to:
  /// **'Green'**
  String get colorGreen;

  /// No description provided for @colorGold.
  ///
  /// In en, this message translates to:
  /// **'Gold'**
  String get colorGold;

  /// No description provided for @diceSmall.
  ///
  /// In en, this message translates to:
  /// **'Small'**
  String get diceSmall;

  /// No description provided for @diceBig.
  ///
  /// In en, this message translates to:
  /// **'Big'**
  String get diceBig;

  /// No description provided for @diceOdd.
  ///
  /// In en, this message translates to:
  /// **'Odd'**
  String get diceOdd;

  /// No description provided for @diceEven.
  ///
  /// In en, this message translates to:
  /// **'Even'**
  String get diceEven;

  /// No description provided for @diceTriple.
  ///
  /// In en, this message translates to:
  /// **'Three alike'**
  String get diceTriple;

  /// No description provided for @tripleNote.
  ///
  /// In en, this message translates to:
  /// **'4 to 10 is small, 11 to 17 is big. When all three dice are the same, only “Three alike” wins.'**
  String get tripleNote;

  /// No description provided for @sherBaaz.
  ///
  /// In en, this message translates to:
  /// **'Sher ya Baaz'**
  String get sherBaaz;

  /// No description provided for @andarBahar.
  ///
  /// In en, this message translates to:
  /// **'Andar Bahar'**
  String get andarBahar;

  /// No description provided for @saatGame.
  ///
  /// In en, this message translates to:
  /// **'Saat Upar Neeche'**
  String get saatGame;

  /// No description provided for @phalChakkar.
  ///
  /// In en, this message translates to:
  /// **'Phal Chakkar'**
  String get phalChakkar;

  /// No description provided for @gaariRace.
  ///
  /// In en, this message translates to:
  /// **'Gaari Race'**
  String get gaariRace;

  /// No description provided for @ghoraRace.
  ///
  /// In en, this message translates to:
  /// **'Ghora Race'**
  String get ghoraRace;

  /// No description provided for @sher.
  ///
  /// In en, this message translates to:
  /// **'Sher'**
  String get sher;

  /// No description provided for @baaz.
  ///
  /// In en, this message translates to:
  /// **'Baaz'**
  String get baaz;

  /// No description provided for @barabar.
  ///
  /// In en, this message translates to:
  /// **'Equal'**
  String get barabar;

  /// No description provided for @andar.
  ///
  /// In en, this message translates to:
  /// **'Andar'**
  String get andar;

  /// No description provided for @bahar.
  ///
  /// In en, this message translates to:
  /// **'Bahar'**
  String get bahar;

  /// No description provided for @under7.
  ///
  /// In en, this message translates to:
  /// **'Below 7'**
  String get under7;

  /// No description provided for @exactly7.
  ///
  /// In en, this message translates to:
  /// **'7'**
  String get exactly7;

  /// No description provided for @over7.
  ///
  /// In en, this message translates to:
  /// **'Above 7'**
  String get over7;

  /// No description provided for @carNo.
  ///
  /// In en, this message translates to:
  /// **'Car {n}'**
  String carNo(int n);

  /// No description provided for @horseNo.
  ///
  /// In en, this message translates to:
  /// **'Horse {n}'**
  String horseNo(int n);

  /// No description provided for @howSher.
  ///
  /// In en, this message translates to:
  /// **'One card each. The higher one wins.'**
  String get howSher;

  /// No description provided for @howAndar.
  ///
  /// In en, this message translates to:
  /// **'On which side will the same card come?'**
  String get howAndar;

  /// No description provided for @howSaat.
  ///
  /// In en, this message translates to:
  /// **'Two dice: below 7, above 7, or exactly 7?'**
  String get howSaat;

  /// No description provided for @howPhal.
  ///
  /// In en, this message translates to:
  /// **'Which fruit will the wheel stop at?'**
  String get howPhal;

  /// No description provided for @howGaari.
  ///
  /// In en, this message translates to:
  /// **'Six cars. Which one comes first?'**
  String get howGaari;

  /// No description provided for @howGhora.
  ///
  /// In en, this message translates to:
  /// **'Eight horses. Which one comes first?'**
  String get howGhora;

  /// No description provided for @fruitBanana.
  ///
  /// In en, this message translates to:
  /// **'Banana'**
  String get fruitBanana;

  /// No description provided for @fruitApple.
  ///
  /// In en, this message translates to:
  /// **'Apple'**
  String get fruitApple;

  /// No description provided for @fruitGrapes.
  ///
  /// In en, this message translates to:
  /// **'Grapes'**
  String get fruitGrapes;

  /// No description provided for @fruitOrange.
  ///
  /// In en, this message translates to:
  /// **'Orange'**
  String get fruitOrange;

  /// No description provided for @fruitWatermelon.
  ///
  /// In en, this message translates to:
  /// **'Watermelon'**
  String get fruitWatermelon;

  /// No description provided for @fruitGuava.
  ///
  /// In en, this message translates to:
  /// **'Guava'**
  String get fruitGuava;

  /// No description provided for @fruitPomegranate.
  ///
  /// In en, this message translates to:
  /// **'Pomegranate'**
  String get fruitPomegranate;

  /// No description provided for @carrom.
  ///
  /// In en, this message translates to:
  /// **'Carrom'**
  String get carrom;

  /// No description provided for @snakes.
  ///
  /// In en, this message translates to:
  /// **'Saanp Seerhi'**
  String get snakes;

  /// No description provided for @tictac.
  ///
  /// In en, this message translates to:
  /// **'Tic Tac Toe'**
  String get tictac;

  /// No description provided for @four.
  ///
  /// In en, this message translates to:
  /// **'Chaar Ki Line'**
  String get four;

  /// No description provided for @rps.
  ///
  /// In en, this message translates to:
  /// **'Pathar Kaghaz Qainchi'**
  String get rps;

  /// No description provided for @memoryGame.
  ///
  /// In en, this message translates to:
  /// **'Yaad ke Card'**
  String get memoryGame;

  /// No description provided for @numbersGame.
  ///
  /// In en, this message translates to:
  /// **'Number Pakro'**
  String get numbersGame;

  /// No description provided for @tambola.
  ///
  /// In en, this message translates to:
  /// **'Tambola'**
  String get tambola;

  /// No description provided for @draughts.
  ///
  /// In en, this message translates to:
  /// **'Draughts'**
  String get draughts;

  /// No description provided for @shatranj.
  ///
  /// In en, this message translates to:
  /// **'Shatranj'**
  String get shatranj;

  /// No description provided for @howCarrom.
  ///
  /// In en, this message translates to:
  /// **'Drag on the board to aim. Pocket your own nine coins first.'**
  String get howCarrom;

  /// No description provided for @howSnakes.
  ///
  /// In en, this message translates to:
  /// **'Ladders take you up, snakes down. 100 wins.'**
  String get howSnakes;

  /// No description provided for @howTictac.
  ///
  /// In en, this message translates to:
  /// **'Three in a row. Two rounds win.'**
  String get howTictac;

  /// No description provided for @howFour.
  ///
  /// In en, this message translates to:
  /// **'Four of your own in a line win.'**
  String get howFour;

  /// No description provided for @howRps.
  ///
  /// In en, this message translates to:
  /// **'Stone, paper or scissors. Three rounds win.'**
  String get howRps;

  /// No description provided for @howMemory.
  ///
  /// In en, this message translates to:
  /// **'Find the pairs. A pair gives another turn.'**
  String get howMemory;

  /// No description provided for @howNumbers.
  ///
  /// In en, this message translates to:
  /// **'A number from 1 to 100 is hidden. Catch it.'**
  String get howNumbers;

  /// No description provided for @howTambola.
  ///
  /// In en, this message translates to:
  /// **'Everybody has a ticket. Call numbers in turn; the server marks them.'**
  String get howTambola;

  /// No description provided for @howDraughts.
  ///
  /// In en, this message translates to:
  /// **'Jump over the other side. Taking is a must.'**
  String get howDraughts;

  /// No description provided for @howShatranj.
  ///
  /// In en, this message translates to:
  /// **'Chess with all the rules. A pawn at the end becomes a queen.'**
  String get howShatranj;

  /// No description provided for @ladderUp.
  ///
  /// In en, this message translates to:
  /// **'{name} climbs up to {n}'**
  String ladderUp(String name, int n);

  /// No description provided for @snakeDown.
  ///
  /// In en, this message translates to:
  /// **'A snake takes {name} down to {n}'**
  String snakeDown(String name, int n);

  /// No description provided for @movedTo.
  ///
  /// In en, this message translates to:
  /// **'{name} is on {n}'**
  String movedTo(String name, int n);

  /// No description provided for @roundTie.
  ///
  /// In en, this message translates to:
  /// **'This round is a tie'**
  String get roundTie;

  /// No description provided for @roundWon.
  ///
  /// In en, this message translates to:
  /// **'{name} wins the round'**
  String roundWon(String name);

  /// No description provided for @roundNo.
  ///
  /// In en, this message translates to:
  /// **'Round {n}'**
  String roundNo(int n);

  /// No description provided for @stone.
  ///
  /// In en, this message translates to:
  /// **'Stone'**
  String get stone;

  /// No description provided for @paper.
  ///
  /// In en, this message translates to:
  /// **'Paper'**
  String get paper;

  /// No description provided for @scissors.
  ///
  /// In en, this message translates to:
  /// **'Scissors'**
  String get scissors;

  /// No description provided for @otherChosen.
  ///
  /// In en, this message translates to:
  /// **'{name} has chosen'**
  String otherChosen(String name);

  /// No description provided for @hiddenBetween.
  ///
  /// In en, this message translates to:
  /// **'The number is between these two.'**
  String get hiddenBetween;

  /// No description provided for @numberFound.
  ///
  /// In en, this message translates to:
  /// **'{name} caught it: {n}'**
  String numberFound(String name, int n);

  /// No description provided for @numberHigher.
  ///
  /// In en, this message translates to:
  /// **'Higher than {n}'**
  String numberHigher(int n);

  /// No description provided for @numberLower.
  ///
  /// In en, this message translates to:
  /// **'Lower than {n}'**
  String numberLower(int n);

  /// No description provided for @sayNumber.
  ///
  /// In en, this message translates to:
  /// **'Say {n}'**
  String sayNumber(int n);

  /// No description provided for @numbersCalled.
  ///
  /// In en, this message translates to:
  /// **'Numbers called: {n} of 90'**
  String numbersCalled(int n);

  /// No description provided for @callNumber.
  ///
  /// In en, this message translates to:
  /// **'Call'**
  String get callNumber;

  /// No description provided for @prizeFive.
  ///
  /// In en, this message translates to:
  /// **'First five numbers'**
  String get prizeFive;

  /// No description provided for @prizeTop.
  ///
  /// In en, this message translates to:
  /// **'Top line'**
  String get prizeTop;

  /// No description provided for @prizeMiddle.
  ///
  /// In en, this message translates to:
  /// **'Middle line'**
  String get prizeMiddle;

  /// No description provided for @prizeBottom.
  ///
  /// In en, this message translates to:
  /// **'Bottom line'**
  String get prizeBottom;

  /// No description provided for @prizeFull.
  ///
  /// In en, this message translates to:
  /// **'Full house'**
  String get prizeFull;

  /// No description provided for @check.
  ///
  /// In en, this message translates to:
  /// **'Check! Save the king.'**
  String get check;

  /// No description provided for @youAre.
  ///
  /// In en, this message translates to:
  /// **'You'**
  String get youAre;

  /// No description provided for @youAreWhite.
  ///
  /// In en, this message translates to:
  /// **'Your coins are white'**
  String get youAreWhite;

  /// No description provided for @youAreBlack.
  ///
  /// In en, this message translates to:
  /// **'Your coins are black'**
  String get youAreBlack;

  /// No description provided for @coinInWay.
  ///
  /// In en, this message translates to:
  /// **'A coin is in the way. Move the striker.'**
  String get coinInWay;

  /// No description provided for @shoot.
  ///
  /// In en, this message translates to:
  /// **'Shoot'**
  String get shoot;

  /// No description provided for @teenHaath.
  ///
  /// In en, this message translates to:
  /// **'Teen Haath'**
  String get teenHaath;

  /// No description provided for @howTeenHaath.
  ///
  /// In en, this message translates to:
  /// **'Three hands. Choose the one that will win.'**
  String get howTeenHaath;

  /// No description provided for @modeSimple.
  ///
  /// In en, this message translates to:
  /// **'Simple'**
  String get modeSimple;

  /// No description provided for @modePro.
  ///
  /// In en, this message translates to:
  /// **'Pro'**
  String get modePro;

  /// No description provided for @modePlus.
  ///
  /// In en, this message translates to:
  /// **'Plus'**
  String get modePlus;

  /// No description provided for @pattiSimpleHow.
  ///
  /// In en, this message translates to:
  /// **'Coffee table, small boot'**
  String get pattiSimpleHow;

  /// No description provided for @pattiProHow.
  ///
  /// In en, this message translates to:
  /// **'Table with chairs, medium boot'**
  String get pattiProHow;

  /// No description provided for @pattiPlusHow.
  ///
  /// In en, this message translates to:
  /// **'Royal table with cakes, high boot'**
  String get pattiPlusHow;

  /// No description provided for @bootIs.
  ///
  /// In en, this message translates to:
  /// **'Boot {n}'**
  String bootIs(String n);

  /// No description provided for @fewPointsFor.
  ///
  /// In en, this message translates to:
  /// **'You need {n} play points for this table. New free points come every day.'**
  String fewPointsFor(String n);

  /// No description provided for @blindBet.
  ///
  /// In en, this message translates to:
  /// **'Blind'**
  String get blindBet;

  /// No description provided for @sideShow.
  ///
  /// In en, this message translates to:
  /// **'Side show'**
  String get sideShow;

  /// No description provided for @sideAsked.
  ///
  /// In en, this message translates to:
  /// **'{name} asks you for a side show'**
  String sideAsked(String name);

  /// No description provided for @sideWaits.
  ///
  /// In en, this message translates to:
  /// **'{a} asked {b} for a side show'**
  String sideWaits(String a, String b);

  /// No description provided for @sideYes.
  ///
  /// In en, this message translates to:
  /// **'Accept'**
  String get sideYes;

  /// No description provided for @sideNo.
  ///
  /// In en, this message translates to:
  /// **'Decline'**
  String get sideNo;

  /// No description provided for @sideCards.
  ///
  /// In en, this message translates to:
  /// **'{name}’s cards in the side show'**
  String sideCards(String name);

  /// No description provided for @winsPot.
  ///
  /// In en, this message translates to:
  /// **'{name} wins!'**
  String winsPot(String name);

  /// No description provided for @discover.
  ///
  /// In en, this message translates to:
  /// **'Discover'**
  String get discover;

  /// No description provided for @profileTab.
  ///
  /// In en, this message translates to:
  /// **'Profile'**
  String get profileTab;

  /// No description provided for @hot.
  ///
  /// In en, this message translates to:
  /// **'Hot'**
  String get hot;

  /// No description provided for @newRooms.
  ///
  /// In en, this message translates to:
  /// **'New'**
  String get newRooms;

  /// No description provided for @chatRooms.
  ///
  /// In en, this message translates to:
  /// **'Chat'**
  String get chatRooms;

  /// No description provided for @seeAll.
  ///
  /// In en, this message translates to:
  /// **'See all'**
  String get seeAll;

  /// No description provided for @topThisWeek.
  ///
  /// In en, this message translates to:
  /// **'Top gifters this week'**
  String get topThisWeek;

  /// No description provided for @bannerRooms.
  ///
  /// In en, this message translates to:
  /// **'Your voice, your mehfil'**
  String get bannerRooms;

  /// No description provided for @bannerRoomsBody.
  ///
  /// In en, this message translates to:
  /// **'Open your own room and invite friends'**
  String get bannerRoomsBody;

  /// No description provided for @bannerVip.
  ///
  /// In en, this message translates to:
  /// **'Be royal'**
  String get bannerVip;

  /// No description provided for @bannerVipBody.
  ///
  /// In en, this message translates to:
  /// **'Frames, emblems and grand entrances'**
  String get bannerVipBody;

  /// No description provided for @bannerRank.
  ///
  /// In en, this message translates to:
  /// **'Reach the top'**
  String get bannerRank;

  /// No description provided for @bannerRankBody.
  ///
  /// In en, this message translates to:
  /// **'New rankings every Monday'**
  String get bannerRankBody;

  /// No description provided for @hostSeat.
  ///
  /// In en, this message translates to:
  /// **'Host'**
  String get hostSeat;

  /// No description provided for @micsAndHost.
  ///
  /// In en, this message translates to:
  /// **'Host and {n}'**
  String micsAndHost(String n);

  /// No description provided for @emoji.
  ///
  /// In en, this message translates to:
  /// **'Emoji'**
  String get emoji;

  /// No description provided for @entered.
  ///
  /// In en, this message translates to:
  /// **'{name} entered the room'**
  String entered(String name);

  /// No description provided for @roomCover.
  ///
  /// In en, this message translates to:
  /// **'Room cover'**
  String get roomCover;

  /// No description provided for @roomBackground.
  ///
  /// In en, this message translates to:
  /// **'Room background'**
  String get roomBackground;

  /// No description provided for @choosePhoto.
  ///
  /// In en, this message translates to:
  /// **'Choose a photo'**
  String get choosePhoto;

  /// No description provided for @roomManage.
  ///
  /// In en, this message translates to:
  /// **'Manage room'**
  String get roomManage;

  /// No description provided for @profileCover.
  ///
  /// In en, this message translates to:
  /// **'Cover photo'**
  String get profileCover;

  /// No description provided for @giftWall.
  ///
  /// In en, this message translates to:
  /// **'Gift wall'**
  String get giftWall;

  /// No description provided for @giftWallEmpty.
  ///
  /// In en, this message translates to:
  /// **'No gifts yet'**
  String get giftWallEmpty;

  /// No description provided for @myRoom.
  ///
  /// In en, this message translates to:
  /// **'My room'**
  String get myRoom;

  /// No description provided for @receivedHere.
  ///
  /// In en, this message translates to:
  /// **'Received in this room'**
  String get receivedHere;

  /// No description provided for @familyLogo.
  ///
  /// In en, this message translates to:
  /// **'Family logo'**
  String get familyLogo;

  /// No description provided for @familyLevel.
  ///
  /// In en, this message translates to:
  /// **'Level {n}'**
  String familyLevel(int n);

  /// No description provided for @familyLevelNext.
  ///
  /// In en, this message translates to:
  /// **'{points} of {next} points'**
  String familyLevelNext(String points, String next);

  /// No description provided for @familyLevelTop.
  ///
  /// In en, this message translates to:
  /// **'{points} points, the highest level'**
  String familyLevelTop(String points);

  /// No description provided for @familyLevelNote.
  ///
  /// In en, this message translates to:
  /// **'Finished tasks give the family points. A higher level brings a better badge and room for more members. Points are not coins.'**
  String get familyLevelNote;

  /// No description provided for @familyRoom.
  ///
  /// In en, this message translates to:
  /// **'Family room'**
  String get familyRoom;

  /// No description provided for @familyRoomOnline.
  ///
  /// In en, this message translates to:
  /// **'{n} in the room now'**
  String familyRoomOnline(int n);

  /// No description provided for @familyRoomQuiet.
  ///
  /// In en, this message translates to:
  /// **'Nobody is in the room. Any member can open it.'**
  String get familyRoomQuiet;

  /// No description provided for @familyRoomNone.
  ///
  /// In en, this message translates to:
  /// **'The leader has not made a family room yet.'**
  String get familyRoomNone;

  /// No description provided for @familyRoomMake.
  ///
  /// In en, this message translates to:
  /// **'Make the family room'**
  String get familyRoomMake;

  /// No description provided for @familyRoomMakeBody.
  ///
  /// In en, this message translates to:
  /// **'It comes on top of your own room. Admins of the family are its moderators.'**
  String get familyRoomMakeBody;

  /// No description provided for @familyRoomMembers.
  ///
  /// In en, this message translates to:
  /// **'Members only'**
  String get familyRoomMembers;

  /// No description provided for @familyRoomAll.
  ///
  /// In en, this message translates to:
  /// **'Everybody'**
  String get familyRoomAll;

  /// No description provided for @familyTasks.
  ///
  /// In en, this message translates to:
  /// **'Family tasks'**
  String get familyTasks;

  /// No description provided for @familyCheckIn.
  ///
  /// In en, this message translates to:
  /// **'Check in'**
  String get familyCheckIn;

  /// No description provided for @familyCheckedIn.
  ///
  /// In en, this message translates to:
  /// **'Checked in today'**
  String get familyCheckedIn;

  /// No description provided for @collectPoints.
  ///
  /// In en, this message translates to:
  /// **'Collect {n}'**
  String collectPoints(int n);

  /// No description provided for @collectedDone.
  ///
  /// In en, this message translates to:
  /// **'Collected'**
  String get collectedDone;

  /// No description provided for @collectedToast.
  ///
  /// In en, this message translates to:
  /// **'{n} points for your family'**
  String collectedToast(int n);

  /// No description provided for @familyLevelUp.
  ///
  /// In en, this message translates to:
  /// **'Your family is now level {n}!'**
  String familyLevelUp(int n);

  /// No description provided for @familyTaskCheckin.
  ///
  /// In en, this message translates to:
  /// **'{n} members check in'**
  String familyTaskCheckin(int n);

  /// No description provided for @familyTaskCheckinWeek.
  ///
  /// In en, this message translates to:
  /// **'{n} check-ins together'**
  String familyTaskCheckinWeek(int n);

  /// No description provided for @familyTaskChat.
  ///
  /// In en, this message translates to:
  /// **'{n} members write in the family chat'**
  String familyTaskChat(int n);

  /// No description provided for @familyTaskRoom.
  ///
  /// In en, this message translates to:
  /// **'{n} members visit the family room'**
  String familyTaskRoom(int n);

  /// No description provided for @familyTaskMic.
  ///
  /// In en, this message translates to:
  /// **'{n} minutes on the microphone'**
  String familyTaskMic(int n);

  /// No description provided for @familyTaskGifts.
  ///
  /// In en, this message translates to:
  /// **'{n} gifts sent by members'**
  String familyTaskGifts(int n);

  /// No description provided for @tasksEnd.
  ///
  /// In en, this message translates to:
  /// **'A new day starts at midnight and a new week on Monday, Pakistan time. Collect points before then.'**
  String get tasksEnd;

  /// No description provided for @errorCheckedIn.
  ///
  /// In en, this message translates to:
  /// **'You already checked in today.'**
  String get errorCheckedIn;

  /// No description provided for @errorTaskOpen.
  ///
  /// In en, this message translates to:
  /// **'This task is not finished yet.'**
  String get errorTaskOpen;

  /// No description provided for @errorTaskCollected.
  ///
  /// In en, this message translates to:
  /// **'Somebody already collected these points.'**
  String get errorTaskCollected;

  /// No description provided for @errorFamilyRoom.
  ///
  /// In en, this message translates to:
  /// **'This family already has a room.'**
  String get errorFamilyRoom;

  /// No description provided for @rank.
  ///
  /// In en, this message translates to:
  /// **'Rank'**
  String get rank;

  /// No description provided for @total.
  ///
  /// In en, this message translates to:
  /// **'Total'**
  String get total;

  /// No description provided for @today.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get today;

  /// No description provided for @thisWeek.
  ///
  /// In en, this message translates to:
  /// **'This week'**
  String get thisWeek;

  /// No description provided for @lastMonth.
  ///
  /// In en, this message translates to:
  /// **'Last month'**
  String get lastMonth;

  /// No description provided for @change.
  ///
  /// In en, this message translates to:
  /// **'Change'**
  String get change;

  /// No description provided for @stSuspended.
  ///
  /// In en, this message translates to:
  /// **'Suspended'**
  String get stSuspended;

  /// No description provided for @stHeld.
  ///
  /// In en, this message translates to:
  /// **'On hold'**
  String get stHeld;

  /// No description provided for @stPaid.
  ///
  /// In en, this message translates to:
  /// **'Paid'**
  String get stPaid;

  /// No description provided for @hostSuspended.
  ///
  /// In en, this message translates to:
  /// **'Your host account is suspended.'**
  String get hostSuspended;

  /// No description provided for @agencySuspended.
  ///
  /// In en, this message translates to:
  /// **'This agency is suspended.'**
  String get agencySuspended;

  /// No description provided for @agencyInvites.
  ///
  /// In en, this message translates to:
  /// **'{name} invites you to join'**
  String agencyInvites(String name);

  /// No description provided for @agencyAsked.
  ///
  /// In en, this message translates to:
  /// **'You asked to join {name}'**
  String agencyAsked(String name);

  /// No description provided for @inviteNeedsHost.
  ///
  /// In en, this message translates to:
  /// **'Apply as a host first. You can accept when you are approved.'**
  String get inviteNeedsHost;

  /// No description provided for @paySoFar.
  ///
  /// In en, this message translates to:
  /// **'Salary and bonus so far'**
  String get paySoFar;

  /// No description provided for @payOfMonth.
  ///
  /// In en, this message translates to:
  /// **'Salary and bonus of the month'**
  String get payOfMonth;

  /// No description provided for @dailyTarget.
  ///
  /// In en, this message translates to:
  /// **'Daily target'**
  String get dailyTarget;

  /// No description provided for @weeklyTarget.
  ///
  /// In en, this message translates to:
  /// **'Weekly target'**
  String get weeklyTarget;

  /// No description provided for @nextBonus.
  ///
  /// In en, this message translates to:
  /// **'Next bonus'**
  String get nextBonus;

  /// No description provided for @allReached.
  ///
  /// In en, this message translates to:
  /// **'All targets reached. Well done!'**
  String get allReached;

  /// No description provided for @workNote.
  ///
  /// In en, this message translates to:
  /// **'Mic time is added when you leave the mic. Salary and bonus are checked after the month ends and then added to your diamonds.'**
  String get workNote;

  /// No description provided for @monthPay.
  ///
  /// In en, this message translates to:
  /// **'Salary and bonus'**
  String get monthPay;

  /// No description provided for @bonusDays.
  ///
  /// In en, this message translates to:
  /// **'Target bonus ({days} days, {weeks} weeks)'**
  String bonusDays(int days, int weeks);

  /// No description provided for @agencyBonus.
  ///
  /// In en, this message translates to:
  /// **'Bonus from the agency'**
  String get agencyBonus;

  /// No description provided for @myTarget.
  ///
  /// In en, this message translates to:
  /// **'My target'**
  String get myTarget;

  /// No description provided for @agencyTarget.
  ///
  /// In en, this message translates to:
  /// **'Target of my agency'**
  String get agencyTarget;

  /// No description provided for @planForHost.
  ///
  /// In en, this message translates to:
  /// **'Reach it in the month and your agency gives you {n} of its commission on your gifts.'**
  String planForHost(String n);

  /// No description provided for @planShare.
  ///
  /// In en, this message translates to:
  /// **'Hosts who reach it get {n} of the commission on their gifts'**
  String planShare(String n);

  /// No description provided for @planNoShare.
  ///
  /// In en, this message translates to:
  /// **'No extra bonus from the agency.'**
  String get planNoShare;

  /// No description provided for @salaryLevels.
  ///
  /// In en, this message translates to:
  /// **'Salary levels'**
  String get salaryLevels;

  /// No description provided for @everyDay.
  ///
  /// In en, this message translates to:
  /// **'Day by day'**
  String get everyDay;

  /// No description provided for @myAgency.
  ///
  /// In en, this message translates to:
  /// **'My agency'**
  String get myAgency;

  /// No description provided for @noAgency.
  ///
  /// In en, this message translates to:
  /// **'You are not in an agency. You can work without one.'**
  String get noAgency;

  /// No description provided for @joinAgency.
  ///
  /// In en, this message translates to:
  /// **'Join'**
  String get joinAgency;

  /// No description provided for @leaveAgencyTitle.
  ///
  /// In en, this message translates to:
  /// **'Leave this agency?'**
  String get leaveAgencyTitle;

  /// No description provided for @leaveAgencyBody.
  ///
  /// In en, this message translates to:
  /// **'To return, the agency must accept you again.'**
  String get leaveAgencyBody;

  /// No description provided for @whatHostsEarn.
  ///
  /// In en, this message translates to:
  /// **'What hosts can earn'**
  String get whatHostsEarn;

  /// No description provided for @targetHours.
  ///
  /// In en, this message translates to:
  /// **'Hours on the mic in a month (0 for none)'**
  String get targetHours;

  /// No description provided for @targetDiamonds.
  ///
  /// In en, this message translates to:
  /// **'Diamonds from gifts in a month (0 for none)'**
  String get targetDiamonds;

  /// No description provided for @shareLabel.
  ///
  /// In en, this message translates to:
  /// **'Bonus for the host: {n} of the commission on their gifts'**
  String shareLabel(String n);

  /// No description provided for @agencyContact.
  ///
  /// In en, this message translates to:
  /// **'WhatsApp number or email'**
  String get agencyContact;

  /// No description provided for @givenToHosts.
  ///
  /// In en, this message translates to:
  /// **'Bonus to your hosts'**
  String get givenToHosts;

  /// No description provided for @yourShare.
  ///
  /// In en, this message translates to:
  /// **'Your share'**
  String get yourShare;

  /// No description provided for @agencyMonthTarget.
  ///
  /// In en, this message translates to:
  /// **'Agency target of the month'**
  String get agencyMonthTarget;

  /// No description provided for @targetRequired.
  ///
  /// In en, this message translates to:
  /// **'Commission is paid only in months that reach the target.'**
  String get targetRequired;

  /// No description provided for @inviteHost.
  ///
  /// In en, this message translates to:
  /// **'Invite a host'**
  String get inviteHost;

  /// No description provided for @targetForHosts.
  ///
  /// In en, this message translates to:
  /// **'Target for my hosts'**
  String get targetForHosts;

  /// No description provided for @noPlan.
  ///
  /// In en, this message translates to:
  /// **'You have not set a target for your hosts.'**
  String get noPlan;

  /// No description provided for @planFrom.
  ///
  /// In en, this message translates to:
  /// **'From {month}: {plan}'**
  String planFrom(String month, String plan);

  /// No description provided for @planNote.
  ///
  /// In en, this message translates to:
  /// **'The bonus comes out of your commission, never out of the host\'s diamonds. A change starts next month, so your hosts keep this month\'s terms.'**
  String get planNote;

  /// No description provided for @planSaved.
  ///
  /// In en, this message translates to:
  /// **'Saved. It counts from {month}.'**
  String planSaved(String month);

  /// No description provided for @commissionRecords.
  ///
  /// In en, this message translates to:
  /// **'Commission payments'**
  String get commissionRecords;

  /// No description provided for @wantsToJoin.
  ///
  /// In en, this message translates to:
  /// **'Wants to join your agency'**
  String get wantsToJoin;

  /// No description provided for @notHostYet.
  ///
  /// In en, this message translates to:
  /// **'Wants to join. You can accept when Mehfil Live has approved them as a host.'**
  String get notHostYet;

  /// No description provided for @hasLeft.
  ///
  /// In en, this message translates to:
  /// **'Left'**
  String get hasLeft;

  /// No description provided for @setTarget.
  ///
  /// In en, this message translates to:
  /// **'Set target'**
  String get setTarget;

  /// No description provided for @targetOf.
  ///
  /// In en, this message translates to:
  /// **'Target: {name}'**
  String targetOf(String name);

  /// No description provided for @targetNote.
  ///
  /// In en, this message translates to:
  /// **'The host sees this target and the progress. Salary follows the rules of Mehfil Live.'**
  String get targetNote;

  /// No description provided for @playAdded.
  ///
  /// In en, this message translates to:
  /// **'The coins are in your wallet.'**
  String get playAdded;

  /// No description provided for @playPending.
  ///
  /// In en, this message translates to:
  /// **'Google Play is still waiting for your payment. The coins come as soon as it arrives.'**
  String get playPending;

  /// No description provided for @playNote.
  ///
  /// In en, this message translates to:
  /// **'You pay through Google Play. If Google returns your money, the coins are taken back.'**
  String get playNote;

  /// No description provided for @errorPlay.
  ///
  /// In en, this message translates to:
  /// **'Google Play could not be reached. A payment you made is safe and is checked again by itself.'**
  String get errorPlay;

  /// No description provided for @errorPurchase.
  ///
  /// In en, this message translates to:
  /// **'Google Play does not confirm this purchase.'**
  String get errorPurchase;

  /// No description provided for @errorOtherAccount.
  ///
  /// In en, this message translates to:
  /// **'This purchase belongs to another account. Sign in with that account to get the coins.'**
  String get errorOtherAccount;

  /// No description provided for @sellerPanel.
  ///
  /// In en, this message translates to:
  /// **'Seller Panel'**
  String get sellerPanel;

  /// No description provided for @sellerStock.
  ///
  /// In en, this message translates to:
  /// **'Coins in my seller wallet'**
  String get sellerStock;

  /// No description provided for @sellerSoldToday.
  ///
  /// In en, this message translates to:
  /// **'Sold today'**
  String get sellerSoldToday;

  /// No description provided for @sellerSoldTotal.
  ///
  /// In en, this message translates to:
  /// **'Sold in total'**
  String get sellerSoldTotal;

  /// No description provided for @sellerRate.
  ///
  /// In en, this message translates to:
  /// **'Selling rate'**
  String get sellerRate;

  /// No description provided for @sellerSend.
  ///
  /// In en, this message translates to:
  /// **'Send coins'**
  String get sellerSend;

  /// No description provided for @sellerBuyerId.
  ///
  /// In en, this message translates to:
  /// **'Customer\'s ID'**
  String get sellerBuyerId;

  /// No description provided for @sellerSendWarning.
  ///
  /// In en, this message translates to:
  /// **'Take the money first and check the name. A sale cannot be undone.'**
  String get sellerSendWarning;

  /// No description provided for @sellerSent.
  ///
  /// In en, this message translates to:
  /// **'Coins sent.'**
  String get sellerSent;

  /// No description provided for @sellerStockShort.
  ///
  /// In en, this message translates to:
  /// **'You do not have that many coins in stock.'**
  String get sellerStockShort;

  /// No description provided for @sellerStockIn.
  ///
  /// In en, this message translates to:
  /// **'Stock from the office'**
  String get sellerStockIn;

  /// No description provided for @sellerStockOut.
  ///
  /// In en, this message translates to:
  /// **'Stock taken back'**
  String get sellerStockOut;

  /// No description provided for @sellerWaiting.
  ///
  /// In en, this message translates to:
  /// **'Your application is being checked.'**
  String get sellerWaiting;

  /// No description provided for @sellerSuspended.
  ///
  /// In en, this message translates to:
  /// **'Your seller account is stopped.'**
  String get sellerSuspended;

  /// No description provided for @sellerAbout.
  ///
  /// In en, this message translates to:
  /// **'Sellers buy coins from us at a lower rate and sell them to customers. We check every application.'**
  String get sellerAbout;

  /// No description provided for @sellerBusiness.
  ///
  /// In en, this message translates to:
  /// **'Business name'**
  String get sellerBusiness;

  /// No description provided for @withdrawHow.
  ///
  /// In en, this message translates to:
  /// **'Choose how to withdraw'**
  String get withdrawHow;

  /// No description provided for @officialWithdraw.
  ///
  /// In en, this message translates to:
  /// **'Official withdrawal'**
  String get officialWithdraw;

  /// No description provided for @officialNote.
  ///
  /// In en, this message translates to:
  /// **'Our team checks the request, then sends the money.'**
  String get officialNote;

  /// No description provided for @sellerWithdraw.
  ///
  /// In en, this message translates to:
  /// **'Coin seller withdrawal'**
  String get sellerWithdraw;

  /// No description provided for @sellerFast.
  ///
  /// In en, this message translates to:
  /// **'Fast: paid as soon as the seller accepts'**
  String get sellerFast;

  /// No description provided for @sellerPayouts.
  ///
  /// In en, this message translates to:
  /// **'Customer withdrawals'**
  String get sellerPayouts;

  /// No description provided for @sellerPaid.
  ///
  /// In en, this message translates to:
  /// **'I have paid'**
  String get sellerPaid;

  /// No description provided for @sellerWaitCustomer.
  ///
  /// In en, this message translates to:
  /// **'Waiting for the customer'**
  String get sellerWaitCustomer;

  /// No description provided for @sellerAcceptCoins.
  ///
  /// In en, this message translates to:
  /// **'These coins leave your stock and reach the customer at once. The office pays you back in PKR.'**
  String get sellerAcceptCoins;

  /// No description provided for @sellerAcceptMoney.
  ///
  /// In en, this message translates to:
  /// **'You send this amount from your own money. The office pays you back after the customer confirms.'**
  String get sellerAcceptMoney;

  /// No description provided for @coinsPayout.
  ///
  /// In en, this message translates to:
  /// **'You get {n} coins in your wallet as soon as the seller accepts.'**
  String coinsPayout(String n);

  /// No description provided for @officialDays.
  ///
  /// In en, this message translates to:
  /// **'Takes {from} to {to} days'**
  String officialDays(int from, int to);

  /// No description provided for @luckyPlay.
  ///
  /// In en, this message translates to:
  /// **'Lucky play'**
  String get luckyPlay;

  /// No description provided for @luckyMine.
  ///
  /// In en, this message translates to:
  /// **'{points} lucky points'**
  String luckyMine(String points);

  /// No description provided for @luckyPoints.
  ///
  /// In en, this message translates to:
  /// **'{points} points'**
  String luckyPoints(String points);

  /// No description provided for @luckyNext.
  ///
  /// In en, this message translates to:
  /// **'{points} more points to unlock {name}'**
  String luckyNext(String points, String name);

  /// No description provided for @luckySend.
  ///
  /// In en, this message translates to:
  /// **'Send a lucky gift'**
  String get luckySend;

  /// No description provided for @luckyClosed.
  ///
  /// In en, this message translates to:
  /// **'Lucky gifts are closed at the moment.'**
  String get luckyClosed;

  /// No description provided for @luckyFree.
  ///
  /// In en, this message translates to:
  /// **'Free box of the day'**
  String get luckyFree;

  /// No description provided for @luckyChances.
  ///
  /// In en, this message translates to:
  /// **'Chance of each result, for every lucky gift'**
  String get luckyChances;

  /// No description provided for @luckyRule.
  ///
  /// In en, this message translates to:
  /// **'Each lucky gift gives you its price ÷ 1,000, times the number drawn, in lucky points. Points are not coins. They cannot be spent, sent or withdrawn. They only unlock the rewards below.'**
  String get luckyRule;

  /// No description provided for @luckyRewards.
  ///
  /// In en, this message translates to:
  /// **'Rewards'**
  String get luckyRewards;

  /// No description provided for @luckyWinners.
  ///
  /// In en, this message translates to:
  /// **'Big draws this week'**
  String get luckyWinners;

  /// No description provided for @luckyWon.
  ///
  /// In en, this message translates to:
  /// **'You got {points} lucky points'**
  String luckyWon(String points);

  /// No description provided for @luckyUnlocked.
  ///
  /// In en, this message translates to:
  /// **'Unlocked: {name}. It is in your bag.'**
  String luckyUnlocked(String name);

  /// No description provided for @roomEarning.
  ///
  /// In en, this message translates to:
  /// **'Room earning'**
  String get roomEarning;

  /// No description provided for @roomToday.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get roomToday;

  /// No description provided for @roomAllTime.
  ///
  /// In en, this message translates to:
  /// **'All time'**
  String get roomAllTime;

  /// No description provided for @roomEarningNote.
  ///
  /// In en, this message translates to:
  /// **'The coins spent on gifts in this room. It is a total to look at, not a balance. A new day starts at midnight, Pakistan time.'**
  String get roomEarningNote;

  /// No description provided for @roomTopSenders.
  ///
  /// In en, this message translates to:
  /// **'Sent the most today'**
  String get roomTopSenders;

  /// No description provided for @roomTopReceivers.
  ///
  /// In en, this message translates to:
  /// **'Received the most today'**
  String get roomTopReceivers;

  /// No description provided for @roomNoGifts.
  ///
  /// In en, this message translates to:
  /// **'No gifts yet today.'**
  String get roomNoGifts;

  /// No description provided for @seatReceived.
  ///
  /// In en, this message translates to:
  /// **'Gifts received here today'**
  String get seatReceived;

  /// No description provided for @tabHot.
  ///
  /// In en, this message translates to:
  /// **'Hot'**
  String get tabHot;

  /// No description provided for @tabStandard.
  ///
  /// In en, this message translates to:
  /// **'Standard'**
  String get tabStandard;

  /// No description provided for @tabPremium.
  ///
  /// In en, this message translates to:
  /// **'Premium'**
  String get tabPremium;

  /// No description provided for @tabLucky.
  ///
  /// In en, this message translates to:
  /// **'Lucky'**
  String get tabLucky;

  /// No description provided for @tabPrime.
  ///
  /// In en, this message translates to:
  /// **'Prime Set'**
  String get tabPrime;

  /// No description provided for @backpack.
  ///
  /// In en, this message translates to:
  /// **'Backpack'**
  String get backpack;

  /// No description provided for @allOnMic.
  ///
  /// In en, this message translates to:
  /// **'All on mic'**
  String get allOnMic;

  /// No description provided for @comboTimes.
  ///
  /// In en, this message translates to:
  /// **'Combo ×{n}'**
  String comboTimes(int n);

  /// No description provided for @comboAgain.
  ///
  /// In en, this message translates to:
  /// **'Combo'**
  String get comboAgain;

  /// No description provided for @primeBadgeNote.
  ///
  /// In en, this message translates to:
  /// **'Sending a Prime gift gives you the Prime badge for 30 days.'**
  String get primeBadgeNote;

  /// No description provided for @primeBadgeWon.
  ///
  /// In en, this message translates to:
  /// **'You now wear the Prime badge'**
  String get primeBadgeWon;

  /// No description provided for @gloryNote.
  ///
  /// In en, this message translates to:
  /// **'These gifts are announced in every room.'**
  String get gloryNote;

  /// No description provided for @bannerIn.
  ///
  /// In en, this message translates to:
  /// **'in {room}'**
  String bannerIn(String room);

  /// No description provided for @goToRoom.
  ///
  /// In en, this message translates to:
  /// **'Go to the room {room}?'**
  String goToRoom(String room);

  /// No description provided for @bagPlay.
  ///
  /// In en, this message translates to:
  /// **'Your frames, entrances and badges. Tap one to wear it or take it off.'**
  String get bagPlay;

  /// No description provided for @topLucky.
  ///
  /// In en, this message translates to:
  /// **'Top Lucky'**
  String get topLucky;

  /// No description provided for @noteLucky.
  ///
  /// In en, this message translates to:
  /// **'Ranked by the lucky points from lucky gifts. A new day starts at midnight, Pakistan time.'**
  String get noteLucky;

  /// No description provided for @ruleLucky.
  ///
  /// In en, this message translates to:
  /// **'Send lucky gifts. The lucky points you get count.'**
  String get ruleLucky;

  /// No description provided for @noteGlory.
  ///
  /// In en, this message translates to:
  /// **'Ranked by the coins spent on Golden Glory gifts. A new week starts on Monday, Pakistan time.'**
  String get noteGlory;

  /// No description provided for @ruleGlory.
  ///
  /// In en, this message translates to:
  /// **'Send Golden Glory gifts. Every coin you spend on them counts.'**
  String get ruleGlory;

  /// No description provided for @luckyDaily.
  ///
  /// In en, this message translates to:
  /// **'Today\'s lucky ranking'**
  String get luckyDaily;

  /// No description provided for @gloryRanking.
  ///
  /// In en, this message translates to:
  /// **'Golden Glory ranking'**
  String get gloryRanking;

  /// No description provided for @topFamily.
  ///
  /// In en, this message translates to:
  /// **'Top Family'**
  String get topFamily;

  /// No description provided for @topAgency.
  ///
  /// In en, this message translates to:
  /// **'Top Agency'**
  String get topAgency;

  /// No description provided for @rankDaily.
  ///
  /// In en, this message translates to:
  /// **'Daily'**
  String get rankDaily;

  /// No description provided for @rankWeekly.
  ///
  /// In en, this message translates to:
  /// **'Weekly'**
  String get rankWeekly;

  /// No description provided for @rankMonthly.
  ///
  /// In en, this message translates to:
  /// **'Monthly'**
  String get rankMonthly;

  /// No description provided for @yesterday.
  ///
  /// In en, this message translates to:
  /// **'Yesterday'**
  String get yesterday;

  /// No description provided for @rankBadges.
  ///
  /// In en, this message translates to:
  /// **'{days, plural, =1{The first three wear a badge for a day. Rankings give fame, not coins.} other{The first three wear a badge for {days} days. Rankings give fame, not coins.}}'**
  String rankBadges(int days);
}

class _LDelegate extends LocalizationsDelegate<L> {
  const _LDelegate();

  @override
  Future<L> load(Locale locale) {
    return SynchronousFuture<L>(lookupL(locale));
  }

  @override
  bool isSupported(Locale locale) => <String>['en', 'ur'].contains(locale.languageCode);

  @override
  bool shouldReload(_LDelegate old) => false;
}

L lookupL(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return LEn();
    case 'ur':
      return LUr();
  }

  throw FlutterError(
    'L.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
